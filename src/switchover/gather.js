// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The gather: one machine's data of the extensions Agent Tower replaces (Agent Plus, Claude Code Plus, Codex Plus,
 * OpenCode Agent Plus) copied into Agent Tower's places. Agent Tower runs it in a process of its own the first time it
 * starts on a machine (src/switchover/), and Agent Plus's migration script (build/to-agent-tower/migrate.js on its side)
 * runs this same file for its gather and finish commands.
 *
 * The gather only reads the old places, so the old extensions keep working after it. It writes a backup of every place
 * the gather or the script's finish touches into ~/.agent-tower-migration/<stamp>/ (files/ holds the copies,
 * manifest.json each path, kind, size and sha256; a file unchanged since the newest earlier backup is linked to it),
 * then copies the data into Agent Tower's places, newest copy winning, rewrites the absolute paths in the JSON files it
 * wrote there, and checks that every target has what its sources had (gather.json in the backup lists it, for later
 * checks). Every step skips what is done already, so a gather that stopped is run again from the start.
 *
 * `c` (discover()) says where everything is on this machine; `run` (makeRun()) collects what a gather says and finds.
 * With c.live, a file that changes or goes while the backup reads it is taken as it was read, or left out, instead of
 * stopping the gather: Agent Tower gathers while VS Code and the old extensions run, the script only when nothing does.
 *
 * Nothing here uses vscode or reads the old extensions' code: their names, and the few of their rules a gather needs
 * (where Claude Code Plus keeps its plans, which files are a supervisors' record, how the supervisors' table merges,
 * the switch record), are written out below.
 *
 * A temporary file of an atomic write, <name>.<pid>.tmp or <name>.<pid>.<n>.tmp, is not carried and not looked for: while
 * its process runs it is half written and goes when the process renames it; a file of a write that was killed is left
 * over, and Agent Tower's sweep of its Claude Code plan folder deletes those a day old.
 */
const crypto = require('crypto');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const codexPlans = require('../engines/codex/plugin-plans');
const claudeData = require('../engines/claude/data-merge');
const engineRegistry = require('../engines/registry');

/* ---------------------------------------------------------------------------------------------------------------- */
/* Names                                                                                                            */

const TOWER_ID = 'xnervwang.agent-tower';
const OLD_ID = 'xnervwang.agent-plus';
/* The extensions that have to be gone before finish, with the earlier ids the Plus extensions went by. */
const OLD_EXTENSIONS = Object.freeze([OLD_ID, 'xnervwang.claude-code-plus', 'xnervwang.codex-plus', 'xnervwang.opencode-agent-plus',
  'xnervwang.claude-code-extras', 'xnervwang.codex-extras']);
const PLUGIN = 'agent-work-plan';
const TOWER_DATA = `${PLUGIN}-agent-tower`;
/* The token mode's mark that it, not the user, stopped Claude Code loading a work plan plugin. */
const UNLOADED_MARKER = 'unloaded-by-token-mode';
/* The work plan plugins in Claude Code: Agent Plus's, then Claude Code Plus's under its two marketplace names, with the
   data folder Claude Code gives each. */
const CLAUDE_OLD = Object.freeze([
  { ref: `${PLUGIN}@agent-plus`, market: 'agent-plus', data: `${PLUGIN}-agent-plus` },
  { ref: `${PLUGIN}@claude-code-plus`, market: 'claude-code-plus', data: `${PLUGIN}-claude-code-plus` },
  { ref: `${PLUGIN}@claude-code-extras`, market: 'claude-code-extras', data: `${PLUGIN}-claude-code-extras` },
].map((o) => Object.freeze(o)));
/* The same in Codex: Agent Plus's, then Codex Plus's under its two names. */
const CODEX_OLD = Object.freeze([
  { id: `${PLUGIN}@agent-plus`, market: 'agent-plus', data: `${PLUGIN}-agent-plus` },
  { id: `${PLUGIN}@codex-plus`, market: 'codex-plus', data: `${PLUGIN}-codex-plus` },
  { id: `${PLUGIN}@codex-extras`, market: 'codex-extras', data: `${PLUGIN}-codex-extras` },
].map((o) => Object.freeze(o)));
/* The copies of the plans the Plus extensions' uninstalls leave in a configuration folder or CODEX_HOME. */
const RESCUE = /^agent-work-plan-plans-/;
/*
 * The model, effort and permission mode kept for each conversation, in the Claude engine's folder (CHOICES under
 * ENGINES): Agent Plus kept the same file the same way in its storage folder of each VS Code profile
 * (<globalStorage>/<extension>/claude), and Agent Tower keeps it in its machine-wide folder
 * (src/engines/claude/choices.js), { <session id>: { model, effort, mode, rewindAt, rewindBefore, at } }, with only the
 * newest CHOICES_MAX by `at`. Claude Code Plus kept each conversation's model and effort in files of its own in its global
 * storage (PLUS_CHOICES), <folder>/<session id>.json holding { v: 1, model, at } or { v: 1, effort, at }, its model
 * "default" for Claude Code's own choice; Agent Tower takes the efforts EFFORTS.
 */
const CHOICES = 'claude/claude-choices.json';
/*
 * The engines whose own files Agent Tower keeps in a machine-wide folder, <home>/.agent-tower/ENGINES/<engine>
 * (src/engines/data-dir.js), which every window and the conversation host read and write as they run; an engine brings
 * in what its storage folders of the VS Code profiles held only the first time it starts with that folder, so what
 * Agent Plus kept for them in its storage folders (<its storage>/<engine>) goes straight into that folder (mergeMachine).
 */
const ENGINES = 'engines';
const MACHINE_ENGINES = engineRegistry.ids((d) => d.plusFolder);
/* The files of an engine's folder that hold an entry per conversation, job, channel, model or CODEX_HOME (the Claude
   engine's src/engines/claude/data-merge.js KEYED; the Codex engine's supervisor-choice.js FILE, skill-settings.js
   STATE_FILE and page-info.js WINDOWS_FILE) and the lists (data-merge.js LISTED), merged entry by entry. */
const ENTRY_FILES = Object.freeze([...new Set([...claudeData.KEYED, 'supervisor-choices.json', 'codex-skill-settings.json', 'codex-windows.json'])]);
const LIST_FILES = Object.freeze([...claudeData.LISTED]);
/* data-dir.js MARK, the record of which folders an engine has merged; it is left out of copies, so that an engine's
   record says only what it merged itself. */
const MERGE_MARK = '.merged-from.json';
const CHOICES_MAX = 2000;
const PLUS_STORAGE = 'xnervwang.claude-code-plus';
const PLUS_CHOICES = Object.freeze([['model', 'models'], ['effort', 'effort-levels']]);
const EFFORTS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const SESSION_FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/i;
/* What of a plugin data folder belongs to the moment or to the registration, and is not carried over. */
const NOT_CARRIED = new Set(['pycache', '__pycache__', 'windows', UNLOADED_MARKER]);
/* A Claude Code conversation's file in a plan folder (the rule Agent Plus's claude-workplan merges them by). */
const CLAUDE_SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.|$)/i;

/* An atomic write's temporary file: <name>.<pid>.tmp, <name>.<pid>.<n>.tmp (n a number or hex), or this file's own
   <name>.migrate-<pid>-<hex>.tmp. */
const TEMP_WRITE = /(?:\.\d+(?:\.[0-9a-z]+)?|\.migrate-\d+-[0-9a-f]+)\.tmp$/i;
const isTempWrite = (rel) => TEMP_WRITE.test(String(rel).split('/').pop());

/* ---------------------------------------------------------------------------------------------------------------- */
/* The old extensions' rules the gather needs                                                                       */

/* Claude Code Plus's data folder in use in configuration folder `config`: the one of its current name when that holds
   DATA_MARK, which its hooks write there, else the one of its earlier name. */
const DATA_MARK = 'data-folder.json';
function claudePlusDir(config) {
  const now = path.join(config, 'plugins', 'data', CLAUDE_OLD[1].data);
  return fs.existsSync(path.join(now, DATA_MARK)) ? now : path.join(config, 'plugins', 'data', CLAUDE_OLD[2].data);
}

/* Where Agent Plus's conversation host copied a part's data (claude, codex, supervisors) while its Plus extension still
   kept it, so that it outlived that extension's uninstall: the precopy. */
const precopyOf = (ap, part) => path.join(ap, 'migrate', part, 'precopy');

/*
 * The state of `part` in Agent Plus's switch record, <ap>/switch.json, which says for each part who keeps it now:
 * { format, parts: { <part>: { state, since, by } } }. 'legacy' (the Plus extension keeps it) when the file is missing,
 * does not parse or does not name the part; otherwise the state written, 'unknown' when it is not a string.
 */
const SWITCH_FILE = 'switch.json';
function switchState(ap, part) {
  const d = readJson(path.join(ap, SWITCH_FILE));
  const parts = d && typeof d === 'object' && d.parts && typeof d.parts === 'object' && !Array.isArray(d.parts) ? d.parts : {};
  if (!Object.prototype.hasOwnProperty.call(parts, part) || parts[part] === null || parts[part] === undefined) return 'legacy';
  const state = parts[part] && typeof parts[part] === 'object' ? parts[part].state : undefined;
  if (state === 'legacy') return 'legacy';
  return typeof state === 'string' && state ? state : 'unknown';
}

/* Codex Plus's plan folders that are folders of their own (a link, from its earlier name, leads to one of them), the
   copies its uninstall left in CODEX_HOME `home` in name order, and every folder its plans can be in. */
const isRealDir = (p) => { const s = lstatOr(p); return !!s && s.isDirectory(); };
const codexPlusDirs = (home) => CODEX_OLD.slice(1).map((o) => path.join(home, 'plugins', 'data', o.data)).filter(isRealDir);
const codexPlusCopies = (home) => namesIn(home).filter((n) => RESCUE.test(n) && isRealDir(path.join(home, n))).map((n) => path.join(home, n)).sort();
const codexPlusSources = (home, ap) => [...codexPlusDirs(home), ...(isRealDir(precopyOf(ap, 'codex')) ? [precopyOf(ap, 'codex')] : []), ...codexPlusCopies(home)];
/* Each conversation's group of `sources` (codexPlans.groupsIn) whose plans parse: one that holds a plan before one that
   does not, then the newest. Map of key -> group. */
function codexBest(sources) {
  const best = new Map();
  for (const dir of sources) {
    for (const [key, g] of codexPlans.groupsIn(dir)) {
      const b = best.get(key);
      if (g.plan && (!b || (holdsPlan(g.id, g.files) !== holdsPlan(b.id, b.files) ? holdsPlan(g.id, g.files) : g.time > b.time))) best.set(key, g);
    }
  }
  return best;
}
/* The conversations of `sources` whose plan the gather would copy into `target`: those mergePlans() copies, where
   `target` has no group with a plan that parses or one older by more than a millisecond, and those fillCodex() fills. */
function codexPending(target, sources) {
  const have = codexPlans.groupsIn(target);
  return [...codexBest(sources)].filter(([key, g]) => {
    const mine = have.get(key);
    return !mine || !mine.plan || (holdsPlan(g.id, g.files) && !holdsPlan(mine.id, mine.files)) || g.time > mine.time + 1;
  }).map(([, g]) => g.id);
}

/*
 * The supervisors' records, as Claude Code Plus and Agent Plus keep them under <dir>: the table, the questions and the
 * relay's records, the files of a few folders, and a conversation's two files at the top. recordsIn() lists those
 * there, as paths relative to `dir`.
 */
const SUPERVISORS = 'supervisors';
const SUPERVISOR_FILES = Object.freeze(['stewards.json', 'steward-questions.json', 'relay/sent.json', 'relay/sends.json']);
const SUPERVISOR_FOLDERS = Object.freeze(['steward-notices', 'stewards-told', 'relay/queued']);
const SUPERVISOR_KEPT = /^(?:[0-9a-f-]{36}|[a-z0-9][a-z0-9-]{0,63}__[A-Za-z0-9][A-Za-z0-9_-]{0,199})\.(?:steward-seen|titling\.json)$/i;
function recordsIn(dir) {
  const out = SUPERVISOR_FILES.filter((f) => fs.existsSync(path.join(dir, f)));
  for (const d of SUPERVISOR_FOLDERS) for (const n of namesIn(path.join(dir, d))) if (n.endsWith('.json')) out.push(`${d}/${n}`);
  return out.concat(namesIn(dir).filter((n) => SUPERVISOR_KEPT.test(n)));
}

/*
 * Supervisors' tables merged: `stewards`, `leads` and `tickets` entry by entry, a later table's entry winning; `former`
 * as the union; `rev` one past the highest and `version` the highest (5 when none says); any other key from the last
 * table that has it.
 */
function mergeTables(tables) {
  const out = {};
  const byKey = { stewards: {}, leads: {}, tickets: {} };
  const former = [];
  let rev = 0, version = 0;
  for (const t of tables) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) continue;
    for (const [k, v] of Object.entries(t)) {
      if (k in byKey) { if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(byKey[k], v); }
      else if (k === 'former') { for (const x of Array.isArray(v) ? v : []) if (!former.includes(x)) former.push(x); }
      else if (k === 'rev') rev = Math.max(rev, Number(v) || 0);
      else if (k === 'version') version = Math.max(version, Number.isInteger(v) ? v : 0);
      else out[k] = v;
    }
  }
  return Object.assign(out, { version: version || 5 }, byKey, former.length ? { former } : {}, { rev: rev + 1 });
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Small file helpers                                                                                               */

const lstatOr = (p) => { try { return fs.lstatSync(p); } catch (_) { return null; } };
const readlinkOr = (p) => { try { return fs.readlinkSync(p); } catch (_) { return null; } };
const vanishedError = (e) => !!e && (e.code === 'ENOENT' || e.code === 'ENOTDIR');
const statOr = (p) => { try { return fs.statSync(p); } catch (_) { return null; } };
const isDir = (p) => { const s = statOr(p); return !!s && s.isDirectory(); };
const isFile = (p) => { const s = statOr(p); return !!s && s.isFile(); };
const real = (p) => { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } };
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return undefined; } };
const readText = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; } };
const namesIn = (dir) => { try { return fs.readdirSync(dir).sort(); } catch (_) { return []; } };
const subdirs = (dir) => namesIn(dir).filter((n) => isDir(path.join(dir, n)));
const join = (base, rel) => (rel ? path.join(base, ...rel.split('/')) : base);
const random = () => crypto.randomBytes(4).toString('hex');
const msgOf = (e) => String((e && e.message) || e || '');

function sha256(file) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(1 << 20);
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

/*
 * Everything under `root`, links not followed (a root that is a link to a folder is read through), in name order:
 * [{ rel, type: 'dir' | 'file' | 'link' | 'special', st, target? }], `rel` with '/' between its parts. `skip(rel,
 * isDir)` leaves an entry out, and a folder it leaves out is not entered.
 */
function walk(root, skip = () => false) {
  const out = [];
  const go = (rel) => {
    let list;
    try { list = fs.readdirSync(join(root, rel), { withFileTypes: true }); } catch (e) { if (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR')) return; throw e; }
    for (const d of list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const r = rel ? `${rel}/${d.name}` : d.name;
      const p = join(root, r);
      const st = lstatOr(p);
      if (!st) continue;
      if (st.isDirectory()) { if (skip(r, true)) continue; out.push({ rel: r, type: 'dir', st }); go(r); }
      else if (skip(r, false)) continue;
      else if (st.isFile()) out.push({ rel: r, type: 'file', st });
      else if (st.isSymbolicLink()) { const target = readlinkOr(p); if (target !== null) out.push({ rel: r, type: 'link', st, target }); }
      else out.push({ rel: r, type: 'special', st });
    }
  };
  go('');
  return out;
}

/* Writes `data` to `file` through a temporary name beside it. `like` (a stat) gives the mode to keep, and its times
   too unless `keepTimes` is false. */
function writeAtomic(file, data, like, keepTimes = true) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.migrate-${process.pid}-${random()}.tmp`;
  try {
    fs.writeFileSync(tmp, data);
    if (like) { fs.chmodSync(tmp, like.mode & 0o7777); if (keepTimes) fs.utimesSync(tmp, like.atime, like.mtime); }
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* never written */ }
    throw e;
  }
}

/* Copies `from` to `to` with its mode and times, through a temporary name. */
function copyKeep(from, to, st = fs.statSync(from)) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const tmp = `${to}.migrate-${process.pid}-${random()}.tmp`;
  try {
    fs.copyFileSync(from, tmp);
    fs.chmodSync(tmp, st.mode & 0o7777);
    fs.utimesSync(tmp, st.atime, st.mtime);
    fs.renameSync(tmp, to);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* never written */ }
    throw e;
  }
}

/* Moves `from` to `to`, by copying and removing when they are on different file systems. */
function moveAside(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try { fs.renameSync(from, to); } catch (e) {
    if (!e || e.code !== 'EXDEV') throw e;
    fs.cpSync(from, to, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true });
    fs.rmSync(from, { recursive: true, force: true });
  }
}

/* The temporary name copyInto and moveInto copy to, beside the target: .<name>.<pid>.migrate-<hex>. */
const TEMP_MOVE = /^\..+\.(\d+)\.migrate-[0-9a-f]{8}$/;
/*
 * Copies folder `from` to `to`, which is not there, through a temporary name beside `to` that is renamed into place, so
 * that `to` never holds part of it. `rename` stands in for fs.renameSync in the tests.
 */
function copyInto(from, to, rename = fs.renameSync) {
  fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
  const tmp = path.join(path.dirname(to), `.${path.basename(to)}.${process.pid}.migrate-${random()}`);
  try {
    fs.cpSync(from, tmp, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true });
    rename(tmp, to);
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}

/*
 * Moves folder `from` to `to`, which is not there, in one rename; across file systems it is copied (copyInto) before
 * `from` is removed. Returns 'renamed' or 'copied'. `rename` stands in for fs.renameSync in the tests.
 */
function moveInto(from, to, rename = fs.renameSync) {
  fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
  try { rename(from, to); return 'renamed'; } catch (e) { if (!e || e.code !== 'EXDEV') throw e; }
  copyInto(from, to, rename);
  fs.rmSync(from, { recursive: true, force: true });
  return 'copied';
}

/* The existing folders of `list`, a folder reached by two paths (a link and what it leads to) once. */
function uniqueDirs(list) {
  const seen = new Set();
  const out = [];
  for (const d of list) {
    if (!d || !isDir(d)) continue;
    const k = real(d);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(d);
  }
  return out;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Paths written in the data                                                                                        */

/*
 * The ways the home folder is written: as HOME says, as the file system resolves it, and on the development
 * machines both /home/<user> and /local/home/<user>, since records can have either.
 */
function homeForms(home) {
  const out = new Set();
  const add = (p) => {
    if (!p) return;
    const n = p.length > 1 ? p.replace(/[\\/]+$/, '') : p;
    out.add(n);
    let m = /^\/home\/([^/]+)$/.exec(n);
    if (m) out.add(`/local/home/${m[1]}`);
    m = /^\/local\/home\/([^/]+)$/.exec(n);
    if (m) out.add(`/home/${m[1]}`);
  };
  add(home);
  try { add(fs.realpathSync(home)); } catch (_) { /* not there */ }
  return [...out];
}

const ABSOLUTE = /^(?:\/|~[\\/]|[A-Za-z]:[\\/])/;
const HOME_SEGMENTS = new Map([['.agent-plus', '.agent-tower'], ['.agent-plus-chat', '.agent-tower-chat']]);
const DATA_SEGMENTS = new Set([...CLAUDE_OLD.map((o) => o.data), ...CODEX_OLD.map((o) => o.data)]);

/*
 * `value` with the old folders in it renamed, when the whole of it is an absolute path; anything else comes back as
 * it is. Only a whole path segment is renamed, and only where it is the old folder: .agent-plus and .agent-plus-chat
 * right in the home folder, .opencode-agent-plus there when plans or scratch follows (or opencode, the downloads finish
 * copies, unless `downloads` is false), a plugin data folder under plugins/data, and the extension's folder under
 * globalStorage or workspaceStorage/<hash>. Where the two chat pages' folders are not those in the home folder, `oap`
 * names OpenCode Agent Plus's (OPENCODE_AGENT_PLUS_HOME) and `chat` Agent Tower's (AGENT_TOWER_CHAT_HOME): a path under
 * `oap` is taken as one under .opencode-agent-plus, and one that comes out under .agent-tower-chat goes under `chat`.
 */
function rewritePath(value, forms, { downloads = true, oap = '', chat = '' } = {}) {
  if (typeof value !== 'string' || !ABSOLUTE.test(value)) return value;
  const carried = downloads ? ['plans', 'scratch', 'opencode'] : ['plans', 'scratch'];
  const homeChat = path.join(forms[0] || '~', '.agent-tower-chat');
  const v = oap ? swapRoot(value, oap, homeChat, carried) : value;
  let out = v !== value ? v : renameSegments(value, forms, downloads);
  if (chat) for (const f of [...forms, '~']) out = swapRoot(out, path.join(f, '.agent-tower-chat'), chat);
  return out;
}

/* `value` with folder `from` at its start replaced by `to`: where it is `from` itself, or `from` and a separator and,
   when `names` is given, one of those names. */
function swapRoot(value, from, to, names = null) {
  if (!from || !value.startsWith(from)) return value;
  const rest = value.slice(from.length);
  if (rest && !/^[\\/]/.test(rest)) return value;
  if (names && !names.includes(rest.split(/[\\/]/)[1] || '')) return value;
  return to + rest;
}

/* rewritePath's renaming of the old folders' segments. */
function renameSegments(value, forms, downloads) {
  const parts = value.split(/([\\/])/);
  const segs = [];
  for (let i = 0; i < parts.length; i += 2) segs.push(i);
  let changed = false;
  for (let k = 0; k < segs.length; k++) {
    const i = segs[k];
    const seg = parts[i];
    const before = parts.slice(0, i).join('');
    const parent = before.length > 1 ? before.replace(/[\\/]$/, '') : before;
    const prev = k > 0 ? parts[segs[k - 1]] : '';
    const prev2 = k > 1 ? parts[segs[k - 2]] : '';
    const next = k + 1 < segs.length ? parts[segs[k + 1]] : '';
    const inHome = parent === '~' || forms.includes(parent);
    let to = null;
    if (inHome && HOME_SEGMENTS.has(seg)) to = HOME_SEGMENTS.get(seg);
    else if (inHome && seg === '.opencode-agent-plus' && (next === 'plans' || next === 'scratch' || (downloads && next === 'opencode'))) to = '.agent-tower-chat';
    else if (DATA_SEGMENTS.has(seg) && prev === 'data' && prev2 === 'plugins') to = TOWER_DATA;
    else if (seg === OLD_ID && (prev === 'globalStorage' || prev2 === 'workspaceStorage')) to = TOWER_ID;
    if (to !== null) { parts[i] = to; changed = true; }
  }
  return changed ? parts.join('') : value;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* JSON with comments, edited in place                                                                              */

/* The tokens of JSON with comments and trailing commas: strings, punctuation and other literals, with offsets. */
function lex(text) {
  const toks = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < n && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      toks.push({ t: 'str', s: i, e: Math.min(j + 1, n) });
      i = j + 1;
    } else if (c === '/' && text[i + 1] === '/') {
      const j = text.indexOf('\n', i);
      i = j < 0 ? n : j;
    } else if (c === '/' && text[i + 1] === '*') {
      const j = text.indexOf('*/', i + 2);
      i = j < 0 ? n : j + 2;
    } else if (c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\ufeff') {
      i++;
    } else if ('{}[]:,'.includes(c)) {
      toks.push({ t: c, s: i, e: i + 1 });
      i++;
    } else {
      let j = i;
      while (j < n && !/[\s{}[\]:,"/]/.test(text[j])) j++;
      if (j === i) j = i + 1;
      toks.push({ t: 'lit', s: i, e: j });
      i = j;
    }
  }
  return toks;
}

/*
 * The value in `text` as a tree with offsets: { type: 'obj', members: [{ key, value, s, e, comma }] }, { type: 'arr',
 * items }, { type: 'str' | 'lit', value }, each with s and e; null for a file with nothing in it. Throws on anything
 * else than one value.
 */
function parseJsonc(text) {
  const toks = lex(text);
  let k = 0;
  const fail = (why) => { throw new Error(why); };
  const value = () => {
    const t = toks[k];
    if (!t) fail('the text ends inside a value');
    if (t.t === '{') {
      k++;
      const node = { type: 'obj', s: t.s, e: 0, members: [] };
      while (toks[k] && toks[k].t !== '}') {
        const kt = toks[k];
        if (kt.t !== 'str') fail(`a key was expected at offset ${kt.s}`);
        k++;
        if (!toks[k] || toks[k].t !== ':') fail(`":" was expected after the key at offset ${kt.s}`);
        k++;
        const v = value();
        const m = { key: JSON.parse(text.slice(kt.s, kt.e)), value: v, s: kt.s, e: v.e, comma: null };
        if (toks[k] && toks[k].t === ',') { m.comma = toks[k]; k++; } else if (toks[k] && toks[k].t !== '}') fail(`"," or "}" was expected at offset ${toks[k].s}`);
        node.members.push(m);
      }
      if (!toks[k]) fail('an object is not closed');
      node.e = toks[k].e;
      k++;
      return node;
    }
    if (t.t === '[') {
      k++;
      const node = { type: 'arr', s: t.s, e: 0, items: [] };
      while (toks[k] && toks[k].t !== ']') {
        node.items.push(value());
        if (toks[k] && toks[k].t === ',') k++; else if (toks[k] && toks[k].t !== ']') fail(`"," or "]" was expected at offset ${toks[k].s}`);
      }
      if (!toks[k]) fail('an array is not closed');
      node.e = toks[k].e;
      k++;
      return node;
    }
    if (t.t === 'str') { k++; return { type: 'str', s: t.s, e: t.e, value: JSON.parse(text.slice(t.s, t.e)) }; }
    if (t.t === 'lit') {
      k++;
      const raw = text.slice(t.s, t.e);
      let v;
      try { v = JSON.parse(raw); } catch (_) { fail(`${raw} at offset ${t.s} is not a value`); }
      return { type: 'lit', s: t.s, e: t.e, value: v };
    }
    return fail(`"${t.t}" at offset ${t.s} was not expected`);
  };
  if (!toks.length) return null;
  const root = value();
  if (k < toks.length) fail(`there is more after the value, at offset ${toks[k].s}`);
  return root;
}

/* The plain value of a tree from parseJsonc. */
function plainOf(node) {
  if (!node) return undefined;
  if (node.type === 'obj') { const o = {}; for (const m of node.members) o[m.key] = plainOf(m.value); return o; }
  if (node.type === 'arr') return node.items.map(plainOf);
  return node.value;
}
const parseLoose = (text) => plainOf(parseJsonc(text));

function stringValues(node, out = []) {
  if (!node) return out;
  if (node.type === 'str') out.push(node);
  else if (node.type === 'obj') for (const m of node.members) stringValues(m.value, out);
  else if (node.type === 'arr') for (const v of node.items) stringValues(v, out);
  return out;
}

function applyEdits(text, edits) {
  let out = text;
  for (const ed of [...edits].sort((a, b) => b.s - a.s)) out = out.slice(0, ed.s) + ed.text + out.slice(ed.e);
  return out;
}

/* `text` with the absolute paths among its string values rewritten (rewritePath); keys and everything else as they are. */
function rewriteText(text, forms, how) {
  const edits = [];
  for (const s of stringValues(parseJsonc(text))) {
    const to = rewritePath(s.value, forms, how);
    if (to !== s.value) edits.push({ s: s.s, e: s.e, text: JSON.stringify(to) });
  }
  return { text: applyEdits(text, edits), count: edits.length };
}

/*
 * `text` without member `m` of object `obj`: with the line it had to itself when it had one, a comment after it on
 * that line included, since such a comment is about it; otherwise with the blanks after its comma.
 */
function removeMember(text, obj, m) {
  const i = obj.members.indexOf(m);
  let s = m.s, e = m.comma ? m.comma.e : m.e;
  if (!m.comma && i > 0) return text.slice(0, obj.members[i - 1].comma.s) + text.slice(e);
  const blanks = (at) => { let b = at; while (b < text.length && (text[b] === ' ' || text[b] === '\t')) b++; return b; };
  let a = s;
  while (a > 0 && (text[a - 1] === ' ' || text[a - 1] === '\t')) a--;
  let b = blanks(e);
  if (text.startsWith('//', b)) { const nl = text.indexOf('\n', b); b = nl < 0 ? text.length : (text[nl - 1] === '\r' ? nl - 1 : nl); }
  else if (text.startsWith('/*', b)) {
    const close = text.indexOf('*/', b + 2);
    const after = close < 0 ? -1 : blanks(close + 2);
    if (close >= 0 && !text.slice(b, close).includes('\n') && (after >= text.length || text[after] === '\n' || text[after] === '\r')) b = after;
  }
  const lineEnd = b >= text.length || text[b] === '\n' || text.slice(b, b + 2) === '\r\n';
  if ((a === 0 || text[a - 1] === '\n') && lineEnd) { s = a; e = b >= text.length ? b : b + (text[b] === '\r' ? 2 : 1); }
  else if (m.comma) e = blanks(e);
  return text.slice(0, s) + text.slice(e);
}

/* The object holding the settings: the file itself, the "settings" of a .code-workspace file, none for key bindings. */
function settingsObject(root, kind) {
  if (!root || root.type !== 'obj' || kind === 'keybindings') return null;
  if (kind !== 'workspace') return root;
  const m = root.members.find((x) => x.key === 'settings');
  return m && m.value.type === 'obj' ? m.value : null;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* What is on this machine                                                                                          */

function expandHome(p, home) {
  if (typeof p !== 'string' || !p.trim()) return '';
  let v = p.trim().replace(/\$\{env:HOME\}|\$\{HOME\}|\$HOME(?![A-Za-z0-9_])/g, home);
  if (v === '~') v = home; else if (/^~[\\/]/.test(v)) v = path.join(home, v.slice(2));
  return path.isAbsolute(v) ? path.resolve(v) : '';
}

/* The path of a file: or vscode-remote: URI, as this machine would have it. */
function uriPath(uri) {
  const m = /^(?:file|vscode-remote):\/\/[^/]*(\/.*)$/.exec(String(uri || ''));
  if (!m) return '';
  try { return decodeURIComponent(m[1]); } catch (_) { return ''; }
}

/* VS Code's User folders on this machine: { user, machine, label }, machine being the machine settings file. */
function vscodeDirs(c) {
  const h = c.home;
  const list = [];
  const add = (user, machine, label) => list.push({ user, machine, label });
  if (c.platform === 'darwin') {
    for (const app of ['Code', 'Code - Insiders']) add(path.join(h, 'Library', 'Application Support', app, 'User'), '', app);
  } else {
    for (const s of ['.vscode-server', '.vscode-server-insiders']) add(path.join(h, s, 'data', 'User'), path.join(h, s, 'data', 'Machine', 'settings.json'), s);
    for (const app of ['Code', 'Code - Insiders']) add(path.join(h, '.config', app, 'User'), '', app);
  }
  for (const d of c.opts.vscodeUser) {
    const u = path.resolve(d);
    add(u, path.join(path.dirname(u), 'Machine', 'settings.json'), '--vscode-user');
  }
  const seen = new Set();
  return list.filter((v) => {
    if (!isDir(v.user) && !(v.machine && isFile(v.machine))) return false;
    const k = real(v.user);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/* The old and new storage folders of the extension in one User folder: global storage (also per profile) and each
   workspace's storage that has either. */
function storagePairs(v) {
  const pairs = [];
  const global = (base, label) => pairs.push({ from: path.join(base, 'globalStorage', OLD_ID), to: path.join(base, 'globalStorage', TOWER_ID), label });
  global(v.user, 'global storage');
  for (const p of subdirs(path.join(v.user, 'profiles'))) global(path.join(v.user, 'profiles', p), `global storage of profile ${p}`);
  for (const h of subdirs(path.join(v.user, 'workspaceStorage'))) {
    const b = path.join(v.user, 'workspaceStorage', h);
    if (isDir(path.join(b, OLD_ID)) || isDir(path.join(b, TOWER_ID))) pairs.push({ from: path.join(b, OLD_ID), to: path.join(b, TOWER_ID), label: `workspace storage ${h}` });
  }
  return pairs;
}

const SCAN_SKIP = new Set(['node_modules', '.git', 'build', 'env', '__pycache__']);
const SCAN_DEPTH = 6;

/* The settings files finish renames in: { file, kind: 'settings' | 'workspace' | 'keybindings', why, where }, `where`
   being 'user', 'machine', 'folder' or 'workspace' (scopeReadIn). */
function settingsFiles(c) {
  const out = [];
  const seen = new Set();
  const add = (file, kind, why, where) => {
    if (!isFile(file)) return;
    const k = real(file);
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ file, kind, why, where });
  };
  for (const v of c.vscode) {
    add(path.join(v.user, 'settings.json'), 'settings', `user settings (${v.label})`, 'user');
    add(path.join(v.user, 'keybindings.json'), 'keybindings', `key bindings (${v.label})`, 'user');
    for (const p of subdirs(path.join(v.user, 'profiles'))) {
      add(path.join(v.user, 'profiles', p, 'settings.json'), 'settings', `settings of profile ${p} (${v.label})`, 'user');
      add(path.join(v.user, 'profiles', p, 'keybindings.json'), 'keybindings', `key bindings of profile ${p} (${v.label})`, 'user');
    }
    if (v.machine) add(v.machine, 'settings', `machine settings (${v.label})`, 'machine');
    for (const h of subdirs(path.join(v.user, 'workspaceStorage'))) {
      const w = readJson(path.join(v.user, 'workspaceStorage', h, 'workspace.json'));
      if (!w || typeof w !== 'object') continue;
      const folder = uriPath(w.folder);
      if (folder) add(path.join(folder, '.vscode', 'settings.json'), 'settings', 'folder settings', 'folder');
      const ws = uriPath(w.workspace);
      if (ws && ws.endsWith('.code-workspace')) add(ws, 'workspace', 'workspace file', 'workspace');
    }
  }
  const scan = (root, dir, depth) => {
    let list = [];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const d of list) {
      const p = path.join(dir, d.name);
      if (d.isFile() && d.name.endsWith('.code-workspace')) add(p, 'workspace', `workspace file under ${root}`, 'workspace');
      else if (d.isDirectory() && d.name === '.vscode') add(path.join(p, 'settings.json'), 'settings', `folder settings under ${root}`, 'folder');
      else if (d.isDirectory() && depth < SCAN_DEPTH && !SCAN_SKIP.has(d.name) && !d.name.startsWith('.')) scan(root, p, depth + 1);
    }
  };
  for (const d of c.opts.scan) { const r = path.resolve(d); scan(r, r, 0); }
  return out;
}

/* The channels' env values of `variable` in the settings files, read from the old and the new name of `setting`. */
function channelDirs(c, setting, variable) {
  const out = [];
  for (const s of c.settings) {
    if (s.kind === 'keybindings') continue;
    let obj;
    try { obj = plainOf(settingsObject(parseJsonc(readText(s.file)), s.kind)); } catch (_) { continue; }
    if (!obj || typeof obj !== 'object') continue;
    for (const key of [`agentPlus.${setting}`, `agentTower.${setting}`]) {
      const list = obj[key];
      if (!Array.isArray(list)) continue;
      for (const ch of list) {
        const v = ch && typeof ch === 'object' && ch.env && typeof ch.env === 'object' ? ch.env[variable] : undefined;
        const p = expandHome(v, c.home);
        if (p) out.push({ dir: p, from: `${key} in ${s.file}` });
      }
    }
  }
  return out;
}

/* The folders of one kind: the default, the variable, the channels' and the given ones, each existing one once. */
function folderList(c, { fallback, variable, setting, given, missing }) {
  const found = [{ dir: fallback, from: 'default' }];
  if (c.env[variable]) found.push({ dir: path.resolve(c.env[variable]), from: variable });
  found.push(...channelDirs(c, setting, variable));
  for (const d of given) found.push({ dir: path.resolve(d), from: 'given on the command line' });
  const out = [];
  const seen = new Map();
  for (const f of found) {
    if (!isDir(f.dir)) { if (f.from !== 'default') missing.push(`${f.dir} (${f.from}) does not exist`); continue; }
    const k = real(f.dir);
    if (seen.has(k)) { seen.get(k).from.push(f.from); continue; }
    const e = { dir: f.dir, from: [f.from], isDefault: real(f.dir) === real(fallback) };
    seen.set(k, e);
    out.push(e);
  }
  if (out.length && !out.some((e) => e.isDefault)) out[0].isDefault = true;
  return out;
}

/*
 * Where everything is on this machine: c. `opts` as the migration script takes them: vscodeUser, scan, claudeConfig and
 * codexHome (lists of folders, besides the ones found), noOpencodeAgentPlus. `home`, `platform` and `env` (where
 * CLAUDE_CONFIG_DIR and CODEX_HOME are read) are this process's unless given; `alive(pid)` says whether a process of this machine runs (a lock's or a temporary name's owner); `live`
 * is for a gather while VS Code and the old extensions run (see the top). Every path comes from the home folder, never
 * from the AGENT_PLUS_* or AGENT_TOWER_* variables, but for the two chat pages' folders, which their extensions take
 * from a variable when it is set: OpenCode Agent Plus's from OPENCODE_AGENT_PLUS_HOME, Agent Tower's from
 * AGENT_TOWER_CHAT_HOME (chat/src/paths.js).
 */
function discover(opts = {}, { home = os.homedir(), platform = process.platform, env = process.env, alive = aliveHere, live = false } = {}) {
  const o = { vscodeUser: [], scan: [], claudeConfig: [], codexHome: [], noOpencodeAgentPlus: false, ...opts };
  const named = (k) => (env && env[k] ? path.resolve(env[k]) : '');
  const oapNamed = named('OPENCODE_AGENT_PLUS_HOME'), chatNamed = named('AGENT_TOWER_CHAT_HOME');
  const c = {
    platform, home, env, opts: o, forms: homeForms(home), missing: [], rewrite: { downloads: !o.noOpencodeAgentPlus, oap: oapNamed, chat: chatNamed }, alive, live,
    ap: path.join(home, '.agent-plus'), apChat: path.join(home, '.agent-plus-chat'), oap: oapNamed || path.join(home, '.opencode-agent-plus'),
    tower: path.join(home, '.agent-tower'), towerChat: chatNamed || path.join(home, '.agent-tower-chat'), shared: path.join(home, '.agent-work-plan'),
    mig: path.join(home, '.agent-tower-migration'),
  };
  c.vscode = vscodeDirs(c);
  c.settings = settingsFiles(c);
  c.configs = folderList(c, { fallback: path.join(home, '.claude'), variable: 'CLAUDE_CONFIG_DIR', setting: 'chat.claude.channels', given: o.claudeConfig, missing: c.missing });
  c.codexes = folderList(c, { fallback: path.join(home, '.codex'), variable: 'CODEX_HOME', setting: 'chat.codex.channels', given: o.codexHome, missing: c.missing });
  return c;
}

/*
 * The old places a gather reads that are there, a cheap look that walks nothing: Agent Plus's, its chat page's and
 * OpenCode Agent Plus's folders, the old plugins' data folders and the copies their uninstalls left, and the old
 * extensions' storage in VS Code. None means there is nothing to gather.
 */
function oldPlaces(c) {
  const list = [c.ap, c.apChat, ...(c.opts.noOpencodeAgentPlus ? [] : [c.oap])];
  for (const x of c.configs) list.push(...CLAUDE_OLD.map((o) => path.join(x.dir, 'plugins', 'data', o.data)), ...rescues(x.dir));
  for (const x of c.codexes) list.push(...CODEX_OLD.map((o) => path.join(x.dir, 'plugins', 'data', o.data)), ...rescues(x.dir));
  for (const v of c.vscode) {
    for (const p of storagePairs(v)) {
      list.push(p.from);
      if (path.basename(path.dirname(p.to)) === 'globalStorage') list.push(path.join(path.dirname(p.to), PLUS_STORAGE));
    }
  }
  return list.filter((p) => lstatOr(p));
}

/*
 * When the copy named `name` was made: its name ends in the time, in UTC, as Claude Code Plus writes it (20261108-123456)
 * or as Codex Plus does (2026-11-08T12-34-56-789Z). -Infinity for a name with neither, which so counts as the oldest.
 */
function copyTime(name) {
  const s = path.basename(name).replace(RESCUE, '');
  let m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(s);
  if (m) return Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})-(\d{2})(?:-(\d{3}))?Z$/.exec(s);
  if (m) return Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6], +(m[7] || 0));
  return -Infinity;
}
const byName = (a, b) => (path.basename(a) < path.basename(b) ? -1 : path.basename(a) > path.basename(b) ? 1 : 0);
const oldestFirst = (dirs) => [...dirs].sort((a, b) => (copyTime(a) - copyTime(b)) || byName(a, b));
/* The copies of the plans the uninstalls left in `dir`, oldest first. */
const rescues = (dir) => oldestFirst(namesIn(dir).filter((n) => RESCUE.test(n) && isDir(path.join(dir, n))).map((n) => path.join(dir, n)));
/* Claude Code Plus's data folders in a configuration folder, the one in use first. */
const claudeOldDirs = (config) => uniqueDirs([claudePlusDir(config), ...CLAUDE_OLD.slice(1).map((o) => path.join(config, 'plugins', 'data', o.data))]);
const towerPlanDir = (dir) => path.join(dir, 'plugins', 'data', TOWER_DATA);

/* Agent Tower's places on this machine that the data is copied into. */
function towerPlaces(c) {
  return [c.tower, c.towerChat, ...c.configs.map((x) => towerPlanDir(x.dir)), ...c.codexes.map((x) => towerPlanDir(x.dir)),
    ...c.vscode.flatMap((v) => storagePairs(v).map((p) => p.to))];
}

/* Every path the commands write or remove, and so every path a backup holds; none inside another. */
function backupRoots(c) {
  const list = [c.ap, c.apChat, c.oap, c.tower, c.towerChat, c.shared];
  for (const x of c.configs) {
    const plugins = path.join(x.dir, 'plugins');
    list.push(...rescues(x.dir), path.join(x.dir, 'settings.json'));
    list.push(path.join(plugins, 'installed_plugins.json'), path.join(plugins, 'known_marketplaces.json'));
    for (const n of namesIn(plugins)) if (n.endsWith('.json')) list.push(path.join(plugins, n));
    for (const m of [...CLAUDE_OLD.map((o) => o.market), 'agent-tower']) list.push(path.join(plugins, 'cache', m), path.join(plugins, 'marketplaces', m));
    for (const d of [...CLAUDE_OLD.map((o) => o.data), TOWER_DATA]) list.push(path.join(plugins, 'data', d));
  }
  for (const x of c.codexes) {
    list.push(...rescues(x.dir), path.join(x.dir, 'config.toml'));
    for (const m of [...CODEX_OLD.map((o) => o.market), 'agent-tower']) list.push(path.join(x.dir, 'plugins', 'cache', m));
    for (const d of [...CODEX_OLD.map((o) => o.data), TOWER_DATA]) list.push(path.join(x.dir, 'plugins', 'data', d));
  }
  for (const v of c.vscode) for (const p of storagePairs(v)) list.push(p.from, p.to);
  for (const s of c.settings) list.push(s.file);
  const unique = [...new Set(list.map((p) => path.resolve(p)))].sort();
  return unique.filter((p) => !unique.some((q) => q !== p && p.startsWith(q + path.sep)));
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Processes                                                                                                        */

function aliveHere(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}

/* What stops a command before it writes anything: another run's lock, a check that fails before the writes. */
class Blocked extends Error {}

/*
 * A run of a command: what it says (`say`, each line also passed to `print`), the problems it finds, the files it wrote,
 * what each target must have afterwards (expects), the JSON files it left out because they do not parse, and counts of
 * what it copied by kind (`counts`), for a summary. `stop(step)` is where a test can end the process as if it had been
 * killed, when `stopAt` names that step.
 */
function makeRun(c, command, apply, { print = () => {}, stopAt = '', exit = (code) => process.exit(code) } = {}) {
  const lines = [];
  const run = {
    c, command, apply, lines, problems: [], written: new Set(), expects: [], unparsed: [], stampDir: '', counts: {},
    say: (line = '') => { lines.push(line); print(line); },
    problem: (line) => { run.problems.push(line); run.say(`  PROBLEM  ${line}`); },
    count: (kind, n) => { if (n > 0) run.counts[kind] = (run.counts[kind] || 0) + n; },
    stop: (step) => { if (stopAt && stopAt === step) { run.say(`stopped after ${step} (AGENT_TOWER_MIGRATE_STOP)`); exit(75); } },
  };
  return run;
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/*
 * Counts the conversations whose files a step copies into a plan folder (index.js movedText): one whose plan
 * (<id>.json, at the top or in closed/) comes over counts under the agent's kind (`claude`, `codex`, `chat`); one with
 * no plan among them but its title record (<id>.title.json) counts under `names`; any other under `sides`, which the
 * notice leaves out. The old extensions write a title record for every conversation they list, plan or none, so on a
 * machine where few conversations had a plan most of what comes over is those records. The counts only shape the
 * notice: what is copied, and whether a gather has anything to do (run.js), do not depend on them. `files` is [[id,
 * rel]], each file copied, or due, with the conversation it belongs to.
 */
function countConversations(run, agent, files) {
  const byId = new Map();
  for (const [id, rel] of files) {
    const k = String(id).toLowerCase();
    if (!byId.has(k)) byId.set(k, []);
    byId.get(k).push(String(rel).split('/').pop().toLowerCase());
  }
  let plans = 0, names = 0, sides = 0;
  for (const [k, kept] of byId) {
    if (kept.includes(`${k}.json`)) plans++;
    else if (kept.includes(`${k}.title.json`)) names++;
    else sides++;
  }
  run.count(agent, plans);
  run.count('names', names);
  run.count('sides', sides);
}
/* plural() as the owner of what follows it: 1 conversation's, 2 conversations'. */
const possessive = (n, one, many = `${one}s`) => `${plural(n, one, many)}${n === 1 ? '\'s' : '\''}`;
const listOf = (items) => (items.length ? items.join(', ') : 'none');

/* ---------------------------------------------------------------------------------------------------------------- */
/* Lock and stamps                                                                                                  */

const STALE_LOCK_MS = 60 * 1000;

/* Takes ~/.agent-tower-migration/lock; a lock whose process is gone on this machine is taken over. Returns release(). */
function takeLock(c, run) {
  const dir = path.join(c.mig, 'lock');
  fs.mkdirSync(c.mig, { recursive: true, mode: 0o700 });
  for (let tries = 0; tries < 2; tries++) {
    try {
      fs.mkdirSync(dir, { mode: 0o700 });
      fs.writeFileSync(path.join(dir, 'owner.json'), `${JSON.stringify({ pid: process.pid, host: os.hostname(), at: new Date().toISOString(), command: run.command })}\n`);
      return () => fs.rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      if (!e || e.code !== 'EEXIST') throw e;
      const o = readJson(path.join(dir, 'owner.json')) || {};
      const st = statOr(dir);
      const gone = o.pid ? o.host === os.hostname() && !c.alive(o.pid) : !!st && Date.now() - st.mtimeMs > STALE_LOCK_MS;
      if (!gone) throw new Blocked(`another migration holds ${dir}: process ${o.pid || '?'} on ${o.host || '?'}, since ${o.at || '?'} (${o.command || '?'})`);
      run.say(`note: a run that stopped (process ${o.pid || '?'}, ${o.at || 'time unknown'}) left its lock; taking it over`);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  throw new Blocked(`could not take ${dir}`);
}

const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z(-\d+)?$/;
/* Where a backup's files/ folder `base` holds absolute path `abs`: under it as it is, a Windows drive without its colon
   (C:\Users as C\Users), so that it is a path there as well. */
const heldPath = (base, abs) => path.join(base, String(abs).replace(/^([A-Za-z]):/, '$1'));
const stamps = (c) => namesIn(c.mig).filter((n) => STAMP.test(n));

function newStampDir(c) {
  const base = new Date().toISOString().replace(/[:.]/g, '-');
  for (let i = 1; ; i++) {
    const dir = path.join(c.mig, i === 1 ? base : `${base}-${i}`);
    try { fs.mkdirSync(dir, { recursive: false, mode: 0o700 }); return dir; } catch (e) { if (!e || e.code !== 'EEXIST') throw e; }
  }
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Backup and restore                                                                                               */

/* The files of the newest backup before `stampDir`, by root and path, so that an unchanged file is linked, not copied. */
function previousIndex(c, stampDir) {
  const out = new Map();
  const older = stamps(c).filter((n) => n < path.basename(stampDir) && isFile(path.join(c.mig, n, 'manifest.json')));
  if (!older.length) return out;
  const dir = path.join(c.mig, older[older.length - 1]);
  const m = readJson(path.join(dir, 'manifest.json'));
  for (const r of (m && m.roots) || []) {
    for (const e of r.entries || []) if (e.type === 'file') out.set(`${r.path}\0${e.rel}`, { ...e, file: join(heldPath(path.join(dir, 'files'), r.path), e.rel) });
  }
  return out;
}

/*
 * Copies every root as it is into <stampDir>/files/<its absolute path> and writes manifest.json: for each root its
 * kind ('absent' for one that is not there, which a restore removes again) and every folder, file and link under it,
 * with mode, times, size and sha256. Sockets and other special files are listed as skipped. Each copy is read back
 * and checked against its source's sha256. With c.live a file is read up to COPY_TRIES times while it changes and then
 * held as last read (listed in the root's `unsettled`), and one that goes meanwhile is left out (in `vanished`);
 * without it either stops the backup. Each root's copy is at heldPath(files/, its path).
 */
const COPY_TRIES = 3;
function backup(c, run, roots) {
  const prev = previousIndex(c, run.stampDir);
  const filesDir = path.join(run.stampDir, 'files');
  const manifest = { format: 1, stamp: path.basename(run.stampDir), created: new Date().toISOString(), host: os.hostname(),
    home: c.home, command: run.command, roots: [] };
  let files = 0, bytes = 0, linked = 0, unsettled = 0, vanished = 0;
  for (const root of roots) {
    const st = lstatOr(root);
    const entry = { path: root, kind: 'absent', files: 0, bytes: 0, entries: [], skipped: [] };
    manifest.roots.push(entry);
    if (!st) continue;
    const first = st.isDirectory() ? 'dir' : st.isFile() ? 'file' : st.isSymbolicLink() ? 'link' : 'special';
    entry.kind = first;
    const items = [{ rel: '', type: first, st, target: first === 'link' ? readlinkOr(root) : undefined }, ...(first === 'dir' ? walk(root) : [])];
    const into = heldPath(filesDir, root);
    for (const it of items) {
      if (it.type === 'special') { entry.skipped.push(it.rel); continue; }
      const from = join(root, it.rel), to = join(into, it.rel);
      const rec = { rel: it.rel, type: it.type, mode: it.st.mode & 0o7777, atimeMs: it.st.atimeMs, mtimeMs: it.st.mtimeMs };
      if (it.type === 'dir') fs.mkdirSync(to, { recursive: true, mode: 0o700 });
      else if (it.type === 'link') {
        if (it.target === null) continue;
        fs.mkdirSync(path.dirname(to), { recursive: true });
        rec.target = it.target;
        /* Where links cannot be made (Windows without the right), a live backup keeps the target in the manifest only. */
        try { fs.symlinkSync(it.target, to); } catch (e) { if (!c.live) throw e; (entry.unlinked = entry.unlinked || []).push(it.rel); }
      } else {
        fs.mkdirSync(path.dirname(to), { recursive: true });
        let held = null;
        try { held = copyChecked(from, to, it, prev.get(`${root}\0${it.rel}`), c.live); } catch (e) {
          if (!c.live || !vanishedError(e)) throw e;
          try { fs.unlinkSync(to); } catch (_) { /* never written */ }
          (entry.vanished = entry.vanished || []).push(it.rel);
          vanished++;
          continue;
        }
        if (held.linked) linked++;
        if (held.unsettled) { (entry.unsettled = entry.unsettled || []).push(it.rel); unsettled++; }
        rec.size = held.size;
        rec.sha256 = held.sha256;
        entry.files++;
        entry.bytes += held.size;
      }
      entry.entries.push(rec);
    }
    files += entry.files;
    bytes += entry.bytes;
  }
  writeAtomic(path.join(run.stampDir, 'manifest.json'), `${JSON.stringify(manifest, null, 1)}\n`);
  run.manifest = manifest;
  return { files, bytes, linked, unsettled, vanished, roots: manifest.roots.filter((r) => r.kind !== 'absent').length };
}

/* One file of a backup: linked to `same`, the newest earlier backup's copy, when that holds the same bytes, else copied,
   and read back. Returns { size, sha256, linked, unsettled }; throws when the copy does not match and `live` is false. */
function copyChecked(from, to, it, same, live) {
  for (let i = 1; ; i++) {
    const want = sha256(from);
    let linked = false;
    try { fs.unlinkSync(to); } catch (_) { /* nothing there yet */ }
    if (same && same.sha256 === want && same.size === it.st.size) { try { fs.linkSync(same.file, to); linked = true; } catch (_) { /* copied below */ } }
    if (!linked) { fs.copyFileSync(from, to); fs.chmodSync(to, (it.st.mode & 0o7777) | 0o600); fs.utimesSync(to, it.st.atime, it.st.mtime); }
    const got = sha256(to);
    const size = fs.statSync(to).size;
    if (got === want) return { size, sha256: got, linked, unsettled: false };
    if (!live) throw new Error(`the backup of ${from} does not match it (it changed while being copied?)`);
    if (i >= COPY_TRIES) return { size, sha256: got, linked, unsettled: true };
  }
}

/* Whether the backup in `manifest` holds `p` exactly as it is now; '' when it does, else why not. */
const ORPHAN_MARK = '.orphaned_at';
function heldAsIs(manifest, p) {
  const root = manifest && manifest.roots.find((r) => r.path === p);
  if (!root || root.kind === 'absent') return 'it is not in this run\'s backup';
  const st = lstatOr(p);
  if (!st) return '';
  const byRel = new Map(root.entries.map((e) => [e.rel, e]));
  const kind = st.isDirectory() ? 'dir' : st.isFile() ? 'file' : st.isSymbolicLink() ? 'link' : 'special';
  const items = [{ rel: '', type: kind, st, target: kind === 'link' ? fs.readlinkSync(p) : undefined }, ...(kind === 'dir' ? walk(p) : [])];
  for (const it of items) {
    if (it.type === 'special') continue;
    /* Claude Code marks a plugin's cached copy with .orphaned_at when the plugin is unregistered, which finish does
       after its backup. */
    if (path.basename(it.rel) === ORPHAN_MARK && !byRel.has(it.rel)) continue;
    const e = byRel.get(it.rel);
    const where = it.rel || '(itself)';
    if (!e || e.type !== it.type) return `${where} is not in this run's backup`;
    if (it.type === 'link' && e.target !== it.target) return `${where} leads elsewhere than in this run's backup`;
    if (it.type === 'file' && (e.size !== it.st.size || e.sha256 !== sha256(join(p, it.rel)))) return `${where} changed after this run's backup`;
  }
  return '';
}

/* Puts root `r` of a manifest back from `src` (its copy in the backup), times and modes included. */
function putBack(r, src) {
  for (const e of r.entries) {
    const to = join(r.path, e.rel), from = join(src, e.rel);
    if (e.type === 'dir') fs.mkdirSync(to, { recursive: true });
    else if (e.type === 'link') { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.symlinkSync(e.target, to); }
    else {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
      fs.chmodSync(to, e.mode);
      fs.utimesSync(to, e.atimeMs / 1000, e.mtimeMs / 1000);
    }
  }
  /* A folder's time changes as files are written into it, so the folders are done last, the deepest first. */
  for (const e of [...r.entries].reverse()) {
    if (e.type !== 'dir') continue;
    const to = join(r.path, e.rel);
    fs.chmodSync(to, e.mode);
    fs.utimesSync(to, e.atimeMs / 1000, e.mtimeMs / 1000);
  }
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Merging                                                                                                          */

/* A JSON file that does not parse is left out of a merge, since a newer copy would hide an older good one. */
const unparsedJson = (file) => file.endsWith('.json') && readJson(file) === undefined;

/*
 * Copies into `target` each file and link of `sources` from the source that wrote it last, where `target` has no
 * copy or an older one (by a millisecond or more). An atomic write's temporary file is not taken, and a file that goes
 * before it is copied is left out. With `keep`, a path the target has is never replaced, however old. Returns
 * { copied, expect }: what it copied (or would), and every path the target must have afterwards.
 */
function mergeFiles(run, target, sources, skip = () => false, { keep = false } = {}) {
  const chosen = new Map();
  for (const src of sources) {
    if (!src || !isDir(src)) continue;
    for (const e of walk(src, skip)) {
      if ((e.type !== 'file' && e.type !== 'link') || isTempWrite(e.rel)) continue;
      const file = join(src, e.rel);
      if (e.type === 'file' && unparsedJson(file)) { run.unparsed.push(file); continue; }
      const had = chosen.get(e.rel);
      if (!had || e.st.mtimeMs > had.st.mtimeMs) chosen.set(e.rel, { ...e, file });
    }
  }
  const copied = [];
  for (const [rel, e] of chosen) {
    const dst = join(target, rel);
    const d = lstatOr(dst);
    if (d && (keep || e.type === 'link' || !d.isFile() || e.st.mtimeMs - d.mtimeMs < 1)) continue;
    if (run.apply) {
      try {
        if (e.type === 'link') { fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.symlinkSync(e.target, dst); } else copyKeep(e.file, dst, e.st);
      } catch (err) {
        const unlinkable = e.type === 'link' && run.c.live && err && err.code === 'EPERM';
        if (!unlinkable && (!vanishedError(err) || lstatOr(e.file))) throw err;
        chosen.delete(rel);
        continue;
      }
      run.written.add(dst);
    }
    copied.push(rel);
  }
  return { copied, expect: [...chosen.keys()] };
}

/*
 * The files `pick(dir)` lists in each of `copies`, the copies an uninstall left, oldest first: each file from the newest
 * copy that has it, so that a copy made later wins whatever the times on its files say, and a file that only an older
 * copy has is kept. A JSON file that does not parse is passed over for an older copy's. Returns Map of rel ->
 * { dir, file, st }.
 */
function newestOfCopies(run, copies, pick) {
  const out = new Map();
  for (const dir of copies) {
    for (const rel of pick(dir)) {
      const file = join(dir, rel);
      const st = statOr(file);
      if (!st || !st.isFile()) continue;
      if (unparsedJson(file)) { run.unparsed.push(file); continue; }
      out.set(rel, { dir, file, st });
    }
  }
  return out;
}

/* How many of `chosen`'s values (each with a `dir`) come from each folder. */
function countByDir(chosen) {
  const n = new Map();
  for (const v of chosen) n.set(v.dir, (n.get(v.dir) || 0) + 1);
  return n;
}

/* Whether two files hold the same bytes. */
function sameBytes(a, b) {
  const sa = statOr(a), sb = statOr(b);
  if (!sa || !sb || sa.size !== sb.size) return false;
  try { return fs.readFileSync(a).equals(fs.readFileSync(b)); } catch (_) { return false; }
}

/* An OpenCode conversation's id, as the chat pages name its files (chat/src/workplan SESSION_ID). */
const CHAT_SESSION = /^ses_[0-9A-Za-z]{8,64}$/;

/*
 * What a chat page writes into its plan folder for itself rather than for a conversation, and so is not carried over:
 * config.json, the hook settings each extension writes there when it starts, from its own settings and naming its own
 * storage folder (hook-settings.js writeHookSettings); client-time-zone/<machine>.json and, before it,
 * client-time-zone.json, the time zone its page last reported (hook-settings.js zoneFile); and
 * windows/<pid>.json, what each of its windows shows, rewritten every minute and removed with the window
 * (window-entries.js). OpenCode Agent Plus writes the first and the last as soon as it starts, before it has any
 * conversation, so in a home folder that held nothing of it they are all there is: they are neither counted nor copied,
 * and a gather that finds nothing else has nothing to do (no backup, no notice that something came over). Agent
 * Tower's chat page writes its own of each; one copied over it would also drop Agent Tower's folder from the markers
 * the hooks go by until it writes the file again.
 */
const CHAT_OWN_FILES = new Set(['config.json', 'client-time-zone.json']);
const CHAT_OWN_DIRS = new Set(['windows', 'client-time-zone']);
const chatOwn = (rel, isDir) => (isDir ? CHAT_OWN_DIRS.has(rel) : CHAT_OWN_FILES.has(rel));

/* The conversation a file of a chat page's plan folder belongs to: its name up to the first dot, at the top or in
   closed/, when that is an OpenCode conversation's id; null for any other file. */
function groupOf(rel) {
  const p = rel.split('/');
  const id = p.length === 1 ? p[0].split('.')[0] : p.length === 2 && p[0] === 'closed' ? p[1].split('.')[0] : null;
  return id !== null && CHAT_SESSION.test(id) ? id : null;
}

/* The conversations' groups of files in a plan folder: Map of id -> { dir, files, time }. */
function groupsOf(run, dir) {
  const out = new Map();
  if (!dir || !isDir(dir)) return out;
  for (const e of walk(dir, (rel, d) => d && rel !== 'closed')) {
    if (e.type !== 'file' || isTempWrite(e.rel)) continue;
    const k = groupOf(e.rel);
    if (k === null) continue;
    if (unparsedJson(join(dir, e.rel))) { run.unparsed.push(join(dir, e.rel)); continue; }
    const g = out.get(k) || { dir, files: [], time: 0 };
    g.files.push(e.rel);
    g.time = Math.max(g.time, e.st.mtimeMs);
    out.set(k, g);
  }
  return out;
}

/* Whether `files`, the group of conversation `id` in a plan folder, hold its plan: <id>.json or closed/<id>.json. */
const holdsPlan = (id, files) => files.some((f) => f === `${id}.json` || f === `closed/${id}.json`);

/*
 * Copies into `target` the files of a source's group `g` ({ dir, files }) that the target does not have, or has an older
 * copy of (by a millisecond or more), for a conversation whose group in the target holds no plan. Such a group is
 * what a window that lists the conversations before its gather starts leaves there: a title record of each
 * (chat/src/host/title-record.js), newer than anything of the old extensions', which would otherwise keep the whole
 * group out. Returns the files copied, or due.
 */
function fillGroup(run, target, g) {
  const out = [];
  for (const rel of g.files) {
    const from = join(g.dir, rel), dst = join(target, rel);
    const st = statOr(from), d = statOr(dst);
    if (!st || (d && st.mtimeMs - d.mtimeMs < 1)) continue;
    if (run.apply) {
      try { copyKeep(from, dst, st); } catch (err) { if (!vanishedError(err) || lstatOr(from)) throw err; continue; }
      run.written.add(dst);
    }
    out.push(rel);
  }
  return out;
}

/*
 * The plans of the chat page's OpenCode conversations, merged as plugin-plans.js merges Codex's: a conversation's files
 * move as one group, from the source that has a plan for it and wrote to the group most recently, unless the target's
 * group is as new; a target group that holds no plan is filled file by file (fillGroup). The other folders (retitle/,
 * stewards-told/) are merged file by file. Returns { copied: [id], expect: [id], plans: [id], loose, copiedFiles },
 * `plans` the conversations of `expect` whose plan the target must have, `copiedFiles` [[id, rel]] the files of the
 * source group of each conversation of `copied`, for countConversations().
 */
function mergeChatPlans(run, target, sources) {
  const best = new Map();
  for (const src of sources) {
    for (const [k, g] of groupsOf(run, src)) {
      const b = best.get(k);
      if (!b || (holdsPlan(k, g.files) !== holdsPlan(k, b.files) ? holdsPlan(k, g.files) : g.time > b.time)) best.set(k, g);
    }
  }
  const have = groupsOf({ unparsed: [] }, target);
  const copied = [];
  for (const [k, g] of best) {
    const h = have.get(k);
    if (h && !holdsPlan(k, h.files)) { if (fillGroup(run, target, g).length) copied.push(k); continue; }
    if (h && g.time - h.time < 1) continue;
    copied.push(k);
    if (!run.apply) continue;
    for (const rel of g.files) {
      const dst = join(target, rel);
      try { copyKeep(join(g.dir, rel), dst); } catch (err) { if (!vanishedError(err) || lstatOr(join(g.dir, rel))) throw err; continue; }
      run.written.add(dst);
    }
  }
  const loose = mergeFiles(run, target, sources, (rel, d) => chatOwn(rel, d) || (d ? rel === 'closed' : groupOf(rel) !== null));
  return { copied, expect: [...best.keys()], plans: [...best].filter(([k, g]) => holdsPlan(k, g.files)).map(([k]) => k), loose,
    copiedFiles: copied.flatMap((k) => best.get(k).files.map((rel) => [k, rel])) };
}

/* Rewrites the absolute paths in every JSON file under `dirs`, keeping each file's times. Returns the files changed. */
function rewriteJsonIn(run, dirs) {
  const changed = [];
  for (const d of dirs) {
    for (const e of walk(d)) {
      if (e.type !== 'file' || !e.rel.endsWith('.json')) continue;
      const file = join(d, e.rel);
      const text = readText(file);
      let r;
      try { r = rewriteText(text, run.c.forms, run.c.rewrite); } catch (_) { run.unparsed.push(file); continue; }
      if (!r.count) continue;
      changed.push({ file, count: r.count });
      if (run.apply) { writeAtomic(file, r.text, e.st); run.written.add(file); }
    }
  }
  return changed;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* gather                                                                                                           */

const relList = (list, max = 8) => (list.length <= max ? list.join(', ') : `${list.slice(0, max).join(', ')} and ${list.length - max} more`);
const isClaudeSession = (rel) => { const p = rel.split('/'); return (p.length === 1 && CLAUDE_SESSION.test(p[0])) || (p.length === 2 && p[0] === 'closed' && CLAUDE_SESSION.test(p[1])); };

/* A conversation's files in a Claude Code plan folder: at its top and in closed/ (the rule Agent Plus's claude-workplan
   merges them by). Claude Code Plus's other folders are not taken: retitle/ (renames asked for and not yet made) and
   stewards-told/ (whom it has told who their supervisor is) are of the moment, and its supervisors' records come in
   step 4. */
const claudeSessionFiles = (dir) => walk(dir, (rel, d) => d && rel !== 'closed').filter((e) => e.type === 'file' && isClaudeSession(e.rel) && !isTempWrite(e.rel)).map((e) => e.rel);

/*
 * When Agent Plus took the Claude Code plans over, in epoch milliseconds: the switch record's claude part's `since` once
 * it is agent-plus; null before, or when the record does not say. From then on Claude Code Plus's plugin is disabled in
 * the configuration folder the take-over ran for (Agent Plus's claude-workplan does so on every pass of its host), so nothing
 * writes to its data folder, and a copy of that folder made later holds nothing newer.
 */
function claudeTakenOver(c) {
  if (switchState(c.ap, 'claude') !== 'agent-plus') return null;
  const d = readJson(path.join(c.ap, SWITCH_FILE));
  const since = d && d.parts && d.parts.claude && d.parts.claude.since;
  return Number.isFinite(since) ? since : null;
}

/*
 * Step 2: each configuration folder's Claude Code plans. Each conversation's file comes from the source that wrote it
 * last, a JSON file that does not parse passed over: the precopy, Claude Code Plus's data folders, Agent Plus's, and
 * the copies Claude Code Plus's uninstall left, every one of them, a file two copies hold taken from the newer copy.
 * Those copies are made with fs.cpSync, which gives each file the time of the copy, so in the folder the take-over ran
 * for, their files count as written no later than the take-over; otherwise a copy made on the day of the migration
 * would bring back Claude Code Plus's plan of a conversation Agent Plus has gone on writing since. A file the target
 * holds byte for byte already is not copied again.
 */
function gatherClaude(run) {
  const { c } = run;
  const takenOver = claudeTakenOver(c);
  for (const x of c.configs) {
    const data = path.join(x.dir, 'plugins', 'data');
    const own = path.join(data, CLAUDE_OLD[0].data);
    const precopy = uniqueDirs([x.isDefault ? precopyOf(c.ap, 'claude') : '']);
    const copies = rescues(x.dir);
    const rest = uniqueDirs([...claudeOldDirs(x.dir), own]);
    const target = towerPlanDir(x.dir);
    run.say(`  ${x.dir}: into ${target}`);
    if (!precopy.length && !copies.length && !rest.length) { run.say('    no plans of Agent Plus or Claude Code Plus here'); continue; }
    if (precopy.length || rest.length) run.say(`    from ${[...precopy, ...rest].join(', ')}`);
    const cap = x.isDefault ? takenOver : null;
    const fromCopies = newestOfCopies(run, copies, claudeSessionFiles);
    /* In the order a tie is settled in: the precopy, the copies, the data folders. */
    const candidates = [];
    const fromDir = (dir) => { for (const rel of claudeSessionFiles(dir)) { const file = join(dir, rel); const st = statOr(file); if (st) candidates.push({ rel, dir, file, st, at: st.mtimeMs }); } };
    precopy.forEach(fromDir);
    for (const [rel, e] of fromCopies) candidates.push({ rel, ...e, at: cap === null ? e.st.mtimeMs : Math.min(e.st.mtimeMs, cap) });
    rest.forEach(fromDir);
    const chosen = new Map();
    for (const k of candidates) {
      const had = chosen.get(k.rel);
      if (had && !(k.at > had.at)) continue;
      if (!copies.includes(k.dir) && unparsedJson(k.file)) { run.unparsed.push(k.file); continue; }
      chosen.set(k.rel, k);
    }
    if (copies.length) {
      const used = countByDir(chosen.values());
      run.say(`    and ${plural(copies.length, 'copy', 'copies')} Claude Code Plus's uninstall left, oldest first, a file two of them hold taken from the newer: `
        + `${copies.map((d) => `${d} (${plural(claudeSessionFiles(d).length, 'plan file')}, ${used.get(d) || 0} of them used)`).join(', ')}`);
      if (cap !== null) run.say(`    their files count as written no later than ${new Date(cap).toISOString()}, when Agent Plus took the plans over: a copy gets the time it was made, and Claude Code Plus wrote nothing after that`);
    }
    const due = [...chosen].filter(([rel, ch]) => {
      const dst = join(target, rel);
      const d = statOr(dst);
      return !d || (ch.at - d.mtimeMs >= 1 && !sameBytes(ch.file, dst));
    }).map(([rel]) => rel);
    if (run.apply) {
      for (const rel of due) {
        const ch = chosen.get(rel);
        const dst = join(target, rel);
        const st = ch.at === ch.st.mtimeMs ? ch.st : { mode: ch.st.mode, atime: ch.st.atime, mtime: new Date(ch.at) };
        try { copyKeep(ch.file, dst, st); run.written.add(dst); } catch (e) {
          if (vanishedError(e) && !lstatOr(ch.file)) { chosen.delete(rel); continue; }
          run.problem(`copying ${ch.file} into ${target}: ${msgOf(e)}`);
        }
      }
    }
    run.say(`    ${plural(due.length, 'plan file')} to copy${due.length ? `: ${relList(due)}` : ''}`);
    countConversations(run, 'claude', due.map((rel) => [rel.split('/').pop().slice(0, 36), rel]));
    const extras = mergeFiles(run, target, [own], (rel, d) => NOT_CARRIED.has(rel.split('/')[0]) || (d ? rel === 'closed' : isClaudeSession(rel)));
    if (extras.copied.length) run.say(`    and from ${own}: ${relList(extras.copied)}`);
    run.expects.push({ kind: 'files', what: `Claude Code plans in ${x.dir}`, target, items: [...chosen.keys(), ...extras.expect], config: x.dir });
  }
}

/*
 * After mergePlans(): the conversations whose group in `target` still holds no plan, while a group of `sources` holds
 * one, filled from that group file by file (fillGroup). mergePlans() keeps a target group as new as the sources' though
 * it holds only side files, such as the title record a window writes for each conversation it lists before its gather
 * starts, and of the sources it takes the newest group, which may be another such record. Returns the ids filled.
 */
function fillCodex(run, target, sources) {
  const have = codexPlans.groupsIn(target);
  const out = [];
  for (const [key, g] of codexBest(sources)) {
    const mine = have.get(key);
    if (!holdsPlan(g.id, g.files) || (mine && holdsPlan(mine.id, mine.files))) continue;
    if (fillGroup(run, target, g).length) out.push(g.id);
  }
  return out;
}

/* Step 3: each CODEX_HOME's Codex plans. */
function gatherCodex(run) {
  const { c } = run;
  for (const x of c.codexes) {
    const legacy = x.isDefault ? codexPlusSources(x.dir, c.ap) : [...codexPlusDirs(x.dir), ...codexPlusCopies(x.dir)];
    const backups = x.isDefault ? namesIn(path.join(c.ap, 'backup')).filter((n) => n.startsWith('plans-')).map((n) => path.join(c.ap, 'backup', n, 'codex')) : [];
    const own = path.join(x.dir, 'plugins', 'data', CODEX_OLD[0].data);
    const sources = uniqueDirs([...legacy, own, ...backups]);
    const target = towerPlanDir(x.dir);
    run.say(`  ${x.dir}: into ${target}`);
    if (!sources.length) { run.say('    no plans of Agent Plus or Codex Plus here'); continue; }
    run.say(`    from ${sources.join(', ')}`);
    /* The copies the uninstalls left, Codex Plus's in the CODEX_HOME and Agent Plus's in its backup folder: every one is
       a source above. Each conversation comes from the one that wrote it last (plugin-plans.js mergePlans), and one
       whose plan the target still lacks then from the newest that has it (fillCodex). */
    const copies = [...codexPlusCopies(x.dir), ...backups].filter((d) => sources.includes(d));
    if (copies.length) {
      run.say(`    of them, ${plural(copies.length, 'copy', 'copies')} the uninstalls left (Codex Plus's, then Agent Plus's, each oldest first): `
        + `${copies.map((d) => `${d} (${plural([...codexPlans.groupsIn(d).values()].filter((g) => g.plan).length, 'conversation')})`).join(', ')}`);
    }
    const best = codexBest(sources);
    let due = codexPending(target, sources);
    if (due.length && run.apply) {
      try {
        const r = codexPlans.mergePlans(target, sources);
        for (const s of r.skipped) run.say(`    left out ${s.id}: ${s.why}`);
        for (const id of r.copied) run.written.add(path.join(target, `${id}.json`));
        const filled = fillCodex(run, target, sources);
        due = [...new Map([...r.copied, ...filled].map((id) => [id.toLowerCase(), id])).values()];
      } catch (e) { run.problem(`merging the Codex plans into ${target}: ${msgOf(e)}`); }
    }
    run.say(`    ${plural(due.length, 'conversation')} to copy${due.length ? `: ${relList(due)}` : ''}`);
    countConversations(run, 'codex', due.flatMap((id) => { const g = best.get(String(id).toLowerCase()); return g ? g.files.map((rel) => [id, rel]) : [[id, '']]; }));
    const extras = mergeFiles(run, target, [own], (rel, d) => NOT_CARRIED.has(rel.split('/')[0])
      || (d ? rel === codexPlans.CLOSED_DIR : !rel.includes('/') && codexPlans.SIDE_FILE.test(rel)));
    if (extras.copied.length) run.say(`    and from ${own}: ${relList(extras.copied)}`);
    const planned = (g) => holdsPlan(g.id, g.files);
    run.expects.push({ kind: 'codex', what: `Codex plans in ${x.dir}`, target, items: [...best].filter(([, g]) => !planned(g)).map(([key]) => key) });
    run.expects.push({ kind: 'plans', what: `Codex plans in ${x.dir}`, target, items: [...best.values()].filter(planned).map((g) => g.id) });
    run.expects.push({ kind: 'files', what: `the rest of Agent Plus's Codex plan folder in ${x.dir}`, target, items: extras.expect });
  }
}

const canonical = (v) => (Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}` : JSON.stringify(v));
const withoutRev = (t) => { const o = { ...t }; delete o.rev; return o; };

/*
 * Step 4: the supervisors' table and its records, into ~/.agent-work-plan/supervisors/. While the switch record's
 * supervisors part is not agent-plus, Claude Code Plus keeps them: its data folder, its uninstall's copy and the
 * precopy are merged in, the table entry by entry (mergeTables) and each other record from the copy written last. Of
 * the copies the uninstall left, every one counts, a record two of them hold taken from the newer copy, so that a
 * supervisor removed before the later copy does not come back from the earlier one. stewards-told/ (whom Claude Code
 * Plus has told who their supervisor is) is left out: it is of the moment, and without it a conversation is told once
 * more. Once the part is agent-plus the shared folder is where they are, and Claude Code Plus's copies are older ones
 * that would bring back supervisors removed since, so they are left out.
 */
function gatherSupervisors(run) {
  const { c } = run;
  const target = path.join(c.shared, SUPERVISORS);
  const state = switchState(c.ap, SUPERVISORS);
  run.say(`  into ${target} (the switch record's supervisors part is ${state})`);
  if (state === 'agent-plus') { run.say('    Agent Plus keeps them there already; Claude Code Plus\'s copies are older and are left out'); return; }
  const records = (d) => recordsIn(d).filter((rel) => !rel.startsWith('stewards-told/'));
  const precopy = uniqueDirs([precopyOf(c.ap, SUPERVISORS)]).filter((d) => records(d).length);
  const copies = oldestFirst(c.configs.flatMap((x) => rescues(x.dir)));
  const fromCopies = newestOfCopies(run, copies, records);
  const rest = uniqueDirs(c.configs.flatMap((x) => claudeOldDirs(x.dir))).filter((d) => records(d).length);
  if (!precopy.length && !fromCopies.size && !rest.length) { run.say('    no supervisors\' records of Claude Code Plus here'); return; }
  if (precopy.length || rest.length) run.say(`    from ${[...precopy, ...rest].join(', ')}`);
  const TABLE = 'stewards.json';
  /* In the order a tie is settled in: the precopy, the copies, Claude Code Plus's data folders. */
  const candidates = [];
  const fromDir = (d) => { for (const rel of records(d)) candidates.push({ d, rel, file: join(d, rel) }); };
  precopy.forEach(fromDir);
  for (const [rel, e] of fromCopies) candidates.push({ d: e.dir, rel, file: e.file });
  rest.forEach(fromDir);
  const newest = new Map();
  for (const k of candidates) {
    if (k.rel === TABLE) continue;
    const st = statOr(k.file);
    if (!st || unparsedJson(k.file)) continue;
    const had = newest.get(k.rel);
    if (!had || st.mtimeMs - had.at >= 1) newest.set(k.rel, { d: k.d, dir: k.d, file: k.file, at: st.mtimeMs, st });
  }
  const copied = [];
  for (const [rel, n] of newest) {
    const dst = join(target, rel);
    const have = statOr(dst);
    if (have && n.at - have.mtimeMs < 1) continue;
    copied.push(rel);
    if (run.apply) { copyKeep(n.file, dst, n.st); run.written.add(dst); }
  }
  const tables = [...candidates.filter((k) => k.rel === TABLE), { d: target, file: path.join(target, TABLE) }]
    .map((k) => ({ d: k.d, file: k.file, st: statOr(k.file) })).filter((t) => t.st)
    .sort((a, b) => a.st.mtimeMs - b.st.mtimeMs || (a.d === target) - (b.d === target));
  if (copies.length) {
    const used = countByDir([...newest.values(), ...(fromCopies.has(TABLE) ? [fromCopies.get(TABLE)] : [])]);
    run.say(`    and ${plural(copies.length, 'copy', 'copies')} Claude Code Plus's uninstall left, oldest first, a record two of them hold taken from the newer: `
      + `${copies.map((d) => `${d} (${plural(records(d).length, 'record')}, ${used.get(d) || 0} of them used)`).join(', ')}`);
  }
  const parsed = tables.map((t) => readJson(t.file)).filter((t) => t && typeof t === 'object' && !Array.isArray(t));
  const keys = new Set();
  for (const t of parsed) for (const k of Object.keys((t.stewards && typeof t.stewards === 'object') ? t.stewards : {})) keys.add(k);
  if (tables.some((t) => t.d !== target)) {
    const merged = mergeTables(parsed);
    const cur = readJson(path.join(target, TABLE));
    if (!cur || canonical(withoutRev(merged)) !== canonical(withoutRev(cur))) {
      copied.push(`${TABLE} (${plural(Object.keys(merged.stewards).length, 'supervisor')})`);
      if (run.apply) { writeAtomic(path.join(target, TABLE), `${JSON.stringify(merged, null, 1)}\n`); run.written.add(path.join(target, TABLE)); }
    }
  }
  run.say(`    ${plural(copied.length, 'record')} to write${copied.length ? `: ${relList(copied)}` : ''}`);
  run.count('supervisors', copied.length);
  run.expects.push({ kind: 'files', what: 'the supervisors\' records', target, items: [...newest.keys()] });
  if (keys.size) run.expects.push({ kind: 'stewards', what: 'the supervisors\' table', target: path.join(target, TABLE), items: [...keys] });
}

/*
 * OpenCode Agent Plus's downloads of OpenCode, <its folder>/opencode/<version>/, into Agent Tower's chat folder, where
 * its chat page looks for the one it downloads (chat/src/opencode/download.js). Only finish copies them, after the
 * uninstalls, and a version Agent Tower has already is not copied. Each is left where it is: until then the chat page
 * uses the one of its version from there, and an OpenCode it started runs its subcommands from that path for as long as
 * it runs. A name with a leading dot is a download that did not finish.
 */
function gatherDownloads(run, finishing) {
  const { c } = run;
  const from = path.join(c.oap, 'opencode'), to = path.join(c.towerChat, 'opencode');
  const versions = namesIn(from).filter((n) => { const st = lstatOr(path.join(from, n)); return !n.startsWith('.') && !!st && st.isDirectory(); });
  if (!versions.length) return;
  const have = versions.filter((v) => lstatOr(path.join(to, v)));
  const due = versions.filter((v) => !have.includes(v));
  const line = (more) => `    ${plural(due.length, 'download')} of OpenCode in ${from} ${more}${due.length ? `: ${due.join(', ')}` : ''}`
    + `${have.length ? `; ${have.join(', ')} Agent Tower has already` : ''}`;
  if (!finishing) { run.say(line(`for finish to copy into ${to}`)); return; }
  /* What a finish that was killed while copying left. */
  if (run.apply) for (const n of namesIn(to)) { const m = TEMP_MOVE.exec(n); if (m && !c.alive(Number(m[1]))) fs.rmSync(path.join(to, n), { recursive: true, force: true }); }
  const items = [...have];
  for (const v of due) {
    const src = path.join(from, v);
    items.push(v, ...walk(src).filter((e) => e.type !== 'dir').map((e) => `${v}/${e.rel}`));
    if (!run.apply) continue;
    try { copyInto(src, path.join(to, v)); } catch (e) { run.problem(`copying ${src} into ${to}: ${msgOf(e)}`); }
  }
  run.say(line(`to copy into ${to}, each left in ${from}`));
  run.count('downloads', due.length);
  run.expects.push({ kind: 'files', what: 'OpenCode Agent Plus\'s downloads of OpenCode', target: to, items });
}

/* Step 5: the chat page's folder, with OpenCode Agent Plus's plans, scratch folders and, from finish, downloads. */
function gatherChat(run, finishing) {
  const { c } = run;
  run.say(`  ${c.apChat} into ${c.towerChat}`);
  const rest = mergeFiles(run, c.towerChat, [c.apChat], (rel) => ['opencode-plugin', 'locks', 'windows', 'plans'].includes(rel.split('/')[0]));
  run.say(`    ${plural(rest.copied.length, 'file')} to copy outside plans/`);
  run.count('files', rest.copied.length);
  const useOap = !c.opts.noOpencodeAgentPlus;
  const planSources = [path.join(c.apChat, 'plans'), useOap ? path.join(c.oap, 'plans') : ''];
  const plans = mergeChatPlans(run, path.join(c.towerChat, 'plans'), planSources);
  run.say(`    ${possessive(plans.copied.length, 'conversation')} plans to copy into plans/${useOap ? ` (with ${path.join(c.oap, 'plans')})` : ''}${plans.loose.copied.length ? `, and ${plural(plans.loose.copied.length, 'other file')}` : ''}`);
  countConversations(run, 'chat', plans.copiedFiles);
  run.count('files', plans.loose.copied.length);
  run.expects.push({ kind: 'files', what: 'the chat page\'s folder', target: c.towerChat, items: rest.expect });
  run.expects.push({ kind: 'groups', what: 'the chat page\'s plans', target: path.join(c.towerChat, 'plans'), items: plans.expect.filter((k) => !plans.plans.includes(k)) });
  run.expects.push({ kind: 'plans', what: 'the chat page\'s plans', target: path.join(c.towerChat, 'plans'), items: plans.plans });
  run.expects.push({ kind: 'files', what: 'the chat page\'s plan records', target: path.join(c.towerChat, 'plans'), items: plans.loose.expect });
  if (useOap) {
    const scratch = mergeFiles(run, path.join(c.towerChat, 'scratch'), [path.join(c.oap, 'scratch')]);
    run.say(`    ${plural(scratch.copied.length, 'file')} of ${path.join(c.oap, 'scratch')} to copy into scratch/`);
    run.count('files', scratch.copied.length);
    run.expects.push({ kind: 'files', what: 'OpenCode Agent Plus\'s scratch folders', target: path.join(c.towerChat, 'scratch'), items: scratch.expect });
    gatherDownloads(run, finishing);
  } else run.say(`    ${c.oap} left alone (--no-opencode-agent-plus)`);
}

/* Step 6: the conversation host's engine folders, into the engines' machine-wide folders (mergeMachine). */
function gatherEngines(run) {
  const { c } = run;
  const from = path.join(c.ap, ENGINES), to = path.join(c.tower, ENGINES);
  const r = mergeMachine(run, to, [from]);
  run.say(`  ${from} into ${to}: ${plural(r.copied.length, 'file')} to copy${r.entries ? `, ${plural(r.entries, 'entry', 'entries')} to merge in` : ''}`);
  run.count('files', r.copied.length + r.merged.length);
  run.expects.push({ kind: 'files', what: 'the engines\' folders', target: to, items: r.expect });
}

/* What an entry file (ENTRY_FILES) or list file (LIST_FILES) holds, as an object or an array; undefined when the file
   is not there, null when it holds something else. */
function entriesOf(file, list) {
  if (!lstatOr(file)) return undefined;
  const d = readJson(file);
  if (list) return Array.isArray(d) ? d : null;
  return d && typeof d === 'object' && !Array.isArray(d) ? d : null;
}
/* The time an entry was written, as data-merge.js reads it: its own `at`, or the number it is. */
const entryAt = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : v && typeof v === 'object' && Number.isFinite(Number(v.at)) ? Number(v.at) : 0);

/*
 * Brings into `target`, one of the engines' machine-wide folders (ENGINES, or one engine's in it), what `sources` hold
 * that it lacks, and replaces nothing it holds: these files are in use as the engines run (see ENGINES), so what is
 * there is the newest. A file of ENTRY_FILES that the target holds gets the entries for the keys it lacks, and where
 * `sources` have several for one key, the one written last (entryAt, else the later file); one of LIST_FILES gets the
 * entries it lacks, each once; any other file comes in only where the target has none. A target file that does not
 * parse as its kind is left alone and reported. `skip(rel, isDir)` leaves entries of `sources` out, as walk() takes it;
 * the engines' own merge records (MERGE_MARK) are left out too.
 * Returns { copied: [rel], merged: [rel], entries, expect }: the files copied, the files merged into and the entries
 * they take, and every file the target holds of `sources`.
 */
function mergeMachine(run, target, sources, skip = () => false) {
  const isEntryFile = (rel) => ENTRY_FILES.includes(path.posix.basename(rel));
  const isListFile = (rel) => LIST_FILES.includes(path.posix.basename(rel));
  const leave = (rel, d) => skip(rel, d) || (!d && path.posix.basename(rel) === MERGE_MARK);
  const plain = [];
  const keyed = new Map();
  for (const src of sources) {
    if (!src || !isDir(src)) continue;
    for (const e of walk(src, leave)) {
      if (e.type !== 'file' || isTempWrite(e.rel) || !(isEntryFile(e.rel) || isListFile(e.rel))) continue;
      const list = isListFile(e.rel);
      const file = join(src, e.rel);
      const d = entriesOf(file, list);
      if (!d) { run.unparsed.push(file); continue; }
      keyed.set(e.rel, [...(keyed.get(e.rel) || []), { d, mtimeMs: e.st.mtimeMs, list }]);
    }
    plain.push(src);
  }
  const keyedRels = new Set(keyed.keys());
  const r = mergeFiles(run, target, plain, (rel, d) => leave(rel, d) || (!d && keyedRels.has(rel)), { keep: true });
  const out = { copied: [...r.copied], merged: [], entries: 0, expect: [...r.expect] };
  for (const [rel, copies] of keyed) {
    const dst = join(target, rel);
    const list = copies[0].list;
    const have = entriesOf(dst, list);
    if (have === null) { run.problem(`${dst} does not hold ${list ? 'a list' : 'a JSON object'}, so nothing is merged into it`); continue; }
    let next, added = 0;
    if (list) {
      const seen = new Set((have || []).map((e) => JSON.stringify(e)));
      next = [...(have || [])];
      for (const c of copies) for (const e of c.d) { const k = JSON.stringify(e); if (!seen.has(k)) { seen.add(k); next.push(e); added++; } }
    } else {
      const best = new Map();
      for (const c of copies) {
        for (const [k, v] of Object.entries(c.d)) {
          if (have && Object.prototype.hasOwnProperty.call(have, k)) continue;
          const had = best.get(k);
          const at = entryAt(v);
          if (!had || at > had.at || (at === had.at && c.mtimeMs > had.mtimeMs)) best.set(k, { v, at, mtimeMs: c.mtimeMs });
        }
      }
      added = best.size;
      next = { ...(have || {}), ...Object.fromEntries([...best].map(([k, x]) => [k, x.v])) };
    }
    out.expect.push(rel);
    if (!added) continue;
    if (have === undefined) out.copied.push(rel); else out.merged.push(rel);
    out.entries += added;
    if (run.apply) {
      try { writeAtomic(dst, JSON.stringify(next), lstatOr(dst) || undefined, false); run.written.add(dst); } catch (e) { run.problem(`merging into ${dst}: ${msgOf(e)}`); }
    }
  }
  return out;
}

/* The entries of claude-choices.json `file`: {} when there is none, null when it is there and is not a JSON object. */
function readChoices(file) {
  if (!lstatOr(file)) return {};
  const d = readJson(file);
  return d && typeof d === 'object' && !Array.isArray(d) ? d : null;
}
const choiceAt = (e) => Number(e && e.at) || 0;
/* `all` as Agent Tower writes it: the entries that are objects, newest first, the newest CHOICES_MAX of them. */
const newestChoices = (all) => Object.fromEntries(Object.entries(all).filter(([, e]) => e && typeof e === 'object')
  .sort((a, b) => choiceAt(b[1]) - choiceAt(a[1])).slice(0, CHOICES_MAX));

/*
 * Claude Code Plus's model and effort of each conversation in its storage folder `folder`: Map of session id ->
 * { model?, effort?, at }, `at` the later of the two files', and the files left out, as [{ why, name }]. The checks are the ones
 * Agent Tower reads these files with (choices.js plusChoice), except that a model "default" is kept, as ''.
 */
function plusChoices(folder) {
  const picks = new Map();
  const left = [];
  for (const [field, sub] of PLUS_CHOICES) {
    const dir = path.join(folder, sub);
    for (const n of namesIn(dir)) {
      const file = path.join(dir, n);
      const st = statOr(file);
      if (!st || !st.isFile()) continue;
      const m = SESSION_FILE.exec(n);
      if (!m) { left.push({ why: 'not named after a conversation', name: `${sub}/${n}` }); continue; }
      const d = readJson(file);
      const v = d && typeof d === 'object' ? d[field] : undefined;
      if (typeof v !== 'string' || !v || v.length > 200 || /[\u0000-\u001f]/.test(v)) { left.push({ why: `with no ${field} in it`, name: `${sub}/${n}` }); continue; }
      if (field === 'effort' && !EFFORTS.includes(v)) { left.push({ why: `with effort ${JSON.stringify(v)}, which Agent Tower does not take (it takes ${EFFORTS.join(', ')})`, name: `${sub}/${n}` }); continue; }
      const id = m[1].toLowerCase();
      const at = Number.isFinite(d.at) && d.at > 0 ? d.at : st.mtimeMs;
      const pick = picks.get(id) || { at: 0 };
      pick[field] = field === 'model' && v === 'default' ? '' : v;
      pick.at = Math.max(pick.at, at);
      picks.set(id, pick);
    }
  }
  return { picks, left };
}

/*
 * Step 7, for the model and effort kept for each conversation, into the Claude engine's machine-wide folder (CHOICES
 * under ENGINES), conversation by conversation: that file is in use as the engine runs, so an entry already there stays
 * as it is. Of the others, Agent Plus's entry of the global storage folders `pairs` is taken, the one written last
 * (`at`) where two profiles have one; then each conversation's model and effort that Claude Code Plus kept beside them
 * goes in where the entry has none (a string, '' included, counts as one), and only the newest CHOICES_MAX are kept.
 * Finish runs it again after the uninstalls, when Claude Code Plus's folders may be gone (VS Code removes an
 * uninstalled extension's storage when it next starts), and what came from them is in the file by then.
 */
function gatherChoices(run, pairs) {
  const target = join(path.join(run.c.tower, ENGINES), CHOICES);
  const froms = pairs.map((p) => join(p.from, CHOICES)).filter((f) => lstatOr(f));
  const pluses = [...new Set(pairs.map((p) => path.join(path.dirname(p.to), PLUS_STORAGE)))].filter(isDir);
  if (!froms.length && !pluses.length) return;
  const have = readChoices(target);
  if (have === null) { run.problem(`${target} is not a JSON object, so nothing is merged into it`); return; }
  const all = { ...have };
  const theirs = new Map();
  for (const from of froms) {
    let mine = readChoices(from);
    if (mine === null) { run.unparsed.push(from); mine = {}; }
    let n = 0;
    for (const [id, e] of Object.entries(mine)) {
      if (!e || typeof e !== 'object' || Object.prototype.hasOwnProperty.call(have, id)) continue;
      const t = theirs.get(id);
      if (!t || choiceAt(e) > choiceAt(t)) theirs.set(id, e);
      n++;
    }
    run.say(`  ${from}: ${plural(n, 'conversation')} Agent Tower has no entry for`);
  }
  for (const [id, e] of theirs) all[id] = e;
  const fromMine = theirs.size;
  const picks = new Map();
  const left = [];
  for (const plus of pluses) {
    const got = plusChoices(plus);
    left.push(...got.left.map((l) => ({ ...l, name: `${plus}/${l.name}` })));
    for (const [id, pick] of got.picks) {
      const had = picks.get(id) || { at: 0 };
      for (const [field] of PLUS_CHOICES) if (pick[field] !== undefined && (had[field] === undefined || pick.at > had.at)) had[field] = pick[field];
      had.at = Math.max(had.at, pick.at);
      picks.set(id, had);
    }
  }
  const took = new Map();
  const set = { model: 0, effort: 0 };
  for (const [id, pick] of picks) {
    const t = all[id] && typeof all[id] === 'object' ? all[id] : null;
    const next = t ? { ...t } : {};
    const fields = [];
    for (const [field] of PLUS_CHOICES) {
      if (pick[field] === undefined) continue;
      if (typeof next[field] === 'string') { set[field]++; continue; }
      next[field] = pick[field];
      fields.push(field);
    }
    if (!fields.length) continue;
    next.at = Math.max(choiceAt(t), pick.at);
    all[id] = next;
    took.set(id, fields);
  }
  const kept = newestChoices(all);
  const n = { model: 0, effort: 0 };
  let past = 0;
  for (const [id, fields] of took) { if (id in kept) for (const f of fields) n[f]++; else past++; }
  const text = JSON.stringify(kept);
  const changed = text !== (lstatOr(target) ? readText(target) : JSON.stringify({}));
  if (pluses.length) {
    run.say(`  ${pluses.join(', ')} into ${target}: ${plural(n.model, 'model')} and ${plural(n.effort, 'effort')} of Claude Code Plus's conversations to copy`);
    const groups = new Map();
    for (const l of left) groups.set(l.why, [...(groups.get(l.why) || []), l.name]);
    const why = [...groups].map(([w, names]) => `${plural(names.length, 'file')} ${w} (${relList(names, 3)})`);
    if (set.model || set.effort) why.push(`${plural(set.model, 'model')} and ${plural(set.effort, 'effort')} Agent Tower has already for the conversation`);
    if (past) why.push(`${plural(past, 'conversation')} past the newest ${CHOICES_MAX}`);
    if (why.length) run.say(`    left out: ${why.join('; ')}`);
  }
  if (changed) run.count('choices', [...theirs.keys()].filter((id) => id in kept).length + [...took.keys()].filter((id) => id in kept && !theirs.has(id)).length);
  if (changed && Object.keys(kept).length && run.apply) { writeAtomic(target, text, lstatOr(target) || undefined, false); run.written.add(target); }
  if (Object.keys(kept).length) run.expects.push({ kind: 'choices', what: 'the model and effort kept for each conversation', target, items: Object.keys(kept).filter((id) => !Object.prototype.hasOwnProperty.call(have, id)) });
  return fromMine;
}

/*
 * Step 7: VS Code's global and workspace storage of the extension. Of a global storage folder, the folders of the
 * engines that have a machine-wide folder (MACHINE_ENGINES) go into those (mergeMachine), and the model and effort of
 * each conversation into the Claude engine's (gatherChoices); the rest goes into Agent Tower's storage folder beside
 * it.
 */
function gatherStorage(run) {
  const { c } = run;
  let any = false;
  const globals = [];
  const machine = (rel) => MACHINE_ENGINES.includes(rel.split('/')[0]);
  for (const v of c.vscode) {
    for (const p of storagePairs(v)) {
      const global = path.basename(path.dirname(p.to)) === 'globalStorage';
      if (global && isDir(path.join(path.dirname(p.to), PLUS_STORAGE))) any = true;
      if (global) globals.push(p);
      if (isDir(p.from)) {
        any = true;
        const r = mergeFiles(run, p.to, [p.from], (rel) => global && machine(rel));
        run.say(`  ${p.from} into ${p.to}: ${plural(r.copied.length, 'file')} to copy${global ? ` (the folders of ${MACHINE_ENGINES.join(' and ')} go into ${path.join(c.tower, ENGINES)})` : ''}`);
        run.count('files', r.copied.length);
        run.expects.push({ kind: 'files', what: p.label, target: p.to, items: r.expect });
      }
    }
  }
  const froms = globals.map((p) => p.from).filter(isDir);
  if (froms.length) {
    const to = path.join(c.tower, ENGINES);
    const r = mergeMachine(run, to, froms, (rel, d) => !machine(rel) || (!d && rel === CHOICES));
    run.say(`  the engines' folders of ${plural(froms.length, 'global storage folder')} into ${to}: ${plural(r.copied.length, 'file')} to copy${r.entries ? `, ${plural(r.entries, 'entry', 'entries')} to merge in` : ''}`);
    run.count('files', r.copied.length + r.merged.length);
    run.expects.push({ kind: 'files', what: 'the engines\' folders of VS Code\'s global storage', target: to, items: r.expect });
  }
  if (globals.length) gatherChoices(run, globals);
  if (!any) run.say('  no storage of Agent Plus or Claude Code Plus in VS Code here');
}

/*
 * Step 9: Agent Plus's commands in the key bindings of VS Code's User folders on this machine (the default profile's and
 * each profile's keybindings.json), renamed to Agent Tower's: every string of a binding that names agentPlus.<x> (its
 * command, its when clause, its arguments) gets agentTower.<x>, as each of Agent Plus's commands and context keys has
 * one of that name in Agent Tower. Comments and everything else stay as they are; a file with no such binding, or
 * that does not parse, is not touched. The backup holds each file as it was (backupRoots lists every settings file).
 * Counts the bindings changed as `keys`.
 */
const OLD_PREFIX = 'agentPlus.';
function keyEdits(text) {
  let root;
  try { root = parseJsonc(text); } catch (_) { return null; }
  if (!root || root.type !== 'arr') return null;
  const edits = [];
  let bindings = 0;
  for (const item of root.items) {
    const named = stringValues(item).filter((x) => x.value.includes(OLD_PREFIX));
    if (!named.length) continue;
    bindings++;
    for (const x of named) edits.push({ s: x.s, e: x.e, text: JSON.stringify(x.value.split(OLD_PREFIX).join('agentTower.')) });
  }
  return { edits, bindings };
}
function gatherKeys(run) {
  const { c } = run;
  let n = 0;
  for (const s of c.settings.filter((x) => x.kind === 'keybindings')) {
    const text = readText(s.file);
    if (!text.includes(OLD_PREFIX)) continue;
    const r = keyEdits(text);
    if (!r) { run.say(`  ${s.file}: does not parse, so its key bindings are left as they are`); continue; }
    if (!r.bindings) continue;
    run.say(`  ${s.file}: ${plural(r.bindings, 'key binding')} of Agent Plus's commands to rename to Agent Tower's`);
    n += r.bindings;
    if (run.apply) {
      /* Key bindings are JSON with comments, which the check of the written JSON files (verifyGather) would not take, so
         the file is read back here. */
      try {
        writeAtomic(s.file, applyEdits(text, r.edits), statOr(s.file), false);
        if (!keyEdits(readText(s.file))) run.problem(`${s.file} does not parse after its key bindings were renamed`);
      } catch (e) { run.problem(`renaming the key bindings in ${s.file}: ${msgOf(e)}`); }
    }
  }
  if (!n) run.say('  no key binding of Agent Plus\'s commands');
  run.count('keys', n);
}

/* Steps 8 and 10: the paths in the JSON files of Agent Tower's places (and, from finish, of the shared folder), then
   whether everything written parses and every target has what its sources had. */
function gatherPaths(run, shared) {
  const { c } = run;
  const dirs = [...towerPlaces(c), ...(shared ? [c.shared] : [])];
  const changed = rewriteJsonIn(run, dirs);
  run.count('paths', changed.length);
  run.say(`  ${plural(changed.length, 'JSON file')} with old paths to rewrite${changed.length ? `: ${relList(changed.map((x) => `${x.file} (${x.count})`), 6)}` : ''}`);
  if (!shared) run.say(`  ${c.shared} is rewritten by finish, after the old extensions are gone`);
}

function verifyGather(run) {
  let bad = 0;
  for (const f of run.written) if (f.endsWith('.json') && isFile(f) && readJson(f) === undefined) { run.problem(`${f} does not parse after it was written`); bad++; }
  for (const x of run.expects) {
    const missing = missingOf(x);
    if (missing.length) { run.problem(`${x.what}: ${x.target} lacks ${relList(missing)}`); bad++; }
  }
  const unparsed = [...new Set(run.unparsed)];
  if (unparsed.length) run.say(`  note: ${plural(unparsed.length, 'JSON file')} that ${unparsed.length === 1 ? 'does' : 'do'} not parse ${unparsed.length === 1 ? 'was' : 'were'} left out: ${relList(unparsed, 6)}`);
  run.say(bad ? `  ${plural(bad, 'check')} failed` : `  every written JSON file parses, and every target has all ${plural(run.expects.reduce((n, x) => n + x.items.length, 0), 'item')} of its sources`);
}

/* What of `x.items` its target does not have. */
/*
 * Of the files `missing` from a gather's Claude Code plans `x`, those of conversations whose transcript is gone from the
 * Claude Code folder (no projects/<name>/<id>.jsonl): Agent Tower's daily sweep deletes the plan files of such
 * conversations (chat/src/claude-workplan sweepOrphans), so they are not lost. The folder is the entry's `config`, or
 * for a gather recorded before that, the one its name gives. None when a project folder cannot be read.
 */
function goneClaudePlans(x, missing) {
  if (x.kind !== 'files' || !missing.length) return [];
  const config = x.config || (/^Claude Code plans in (.+)$/.exec(x.what || '') || [])[1];
  if (!config) return [];
  const projects = path.join(config, 'projects');
  const live = new Set();
  let dirs = [];
  try { dirs = fs.readdirSync(projects, { withFileTypes: true }); } catch (e) { if (!e || e.code !== 'ENOENT') return []; }
  for (const d of dirs) {
    if (!d.isDirectory() && !d.isSymbolicLink()) continue;
    let names;
    try { names = fs.readdirSync(path.join(projects, d.name)); } catch (_) { return []; }
    for (const n of names) if (n.endsWith('.jsonl')) live.add(n.slice(0, -6).toLowerCase());
  }
  return missing.filter((rel) => {
    if (!isClaudeSession(rel)) return false;
    const id = rel.split('/').pop().slice(0, 36).toLowerCase();
    return !live.has(id);
  });
}

function missingOf(x) {
  if (x.kind === 'files') return x.items.filter((rel) => !isTempWrite(rel) && !lstatOr(join(x.target, rel)));
  if (x.kind === 'codex') { const have = codexPlans.groupsIn(x.target); return x.items.filter((id) => !have.has(id)); }
  if (x.kind === 'groups') { const have = groupsOf({ unparsed: [] }, x.target); return x.items.filter((k) => !have.has(k)); }
  if (x.kind === 'plans') return x.items.filter((id) => !isFile(join(x.target, `${id}.json`)) && !isFile(join(x.target, `closed/${id}.json`)));
  if (x.kind === 'choices') { const have = readChoices(x.target) || {}; return x.items.filter((id) => !Object.prototype.hasOwnProperty.call(have, id)); }
  if (x.kind === 'stewards') { const t = readJson(x.target); const s = (t && t.stewards) || {}; return x.items.filter((k) => !Object.prototype.hasOwnProperty.call(s, k)); }
  return [];
}

/* The gather steps after the backup, in order. `shared` comes from finish, after the uninstalls: the shared folder's
   paths are rewritten too, and OpenCode Agent Plus's downloads copied. */
async function gatherSteps(run, { shared }) {
  run.say('2. Claude Code plans');
  gatherClaude(run);
  run.stop('claude');
  run.say('3. Codex plans');
  gatherCodex(run);
  run.stop('codex');
  run.say('4. Supervisors');
  gatherSupervisors(run);
  run.stop('supervisors');
  run.say('5. Chat page');
  gatherChat(run, shared);
  run.stop('chat');
  run.say('6. Engines');
  gatherEngines(run);
  run.say('7. VS Code storage');
  gatherStorage(run);
  run.stop('storage');
  run.say('8. Paths');
  gatherPaths(run, shared);
  run.stop('paths');
  run.say('9. Key bindings');
  gatherKeys(run);
  if (run.apply) {
    run.say('10. Check');
    verifyGather(run);
    writeAtomic(path.join(run.stampDir, 'gather.json'), `${JSON.stringify({ format: 1, at: new Date().toISOString(), expects: run.expects }, null, 1)}\n`);
  }
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* check                                                                                                            */

/* Settings Sync's two switches, as VS Code keeps them in its application storage (globalStorage/state.vscdb). */
const SYNC_KEYS = Object.freeze(['sync.enable', 'sync.enable.extensions']);

/*
 * Settings Sync's switches in one VS Code User folder: { on, extensions }, each true, false or null for not set (Settings
 * Sync is then off, and syncs extensions once it is on), null when the folder has no application storage, or { error }.
 * The storage is a SQLite database, read with the sqlite3 program, or with Node's own SQLite module where this Node
 * has one. The query only reads, and an older sqlite3 has no -readonly. A library path set for other programs can
 * leave the system's sqlite3 loading a library of another version, which it refuses, so it is tried once without one.
 */
function syncState(user) {
  const db = path.join(user, 'globalStorage', 'state.vscdb');
  if (!isFile(db)) return null;
  const sql = `SELECT key, value FROM ItemTable WHERE key IN (${SYNC_KEYS.map((k) => `'${k}'`).join(', ')});`;
  let rows = null;
  const program = (env) => cp.spawnSync('sqlite3', [db, sql], { encoding: 'utf8', timeout: 10000, env });
  let r = program(process.env);
  if (r.status !== 0 && (process.env.LD_LIBRARY_PATH || process.env.DYLD_LIBRARY_PATH)) {
    const env = { ...process.env };
    delete env.LD_LIBRARY_PATH;
    delete env.DYLD_LIBRARY_PATH;
    const again = program(env);
    if (again.status === 0) r = again;
  }
  if (r.status === 0) rows = String(r.stdout).split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('|')), l.slice(l.indexOf('|') + 1)]);
  const firstLine = (s) => String(s || '').trim().split('\n')[0].trim();
  const via = r.status === 0 ? '' : `sqlite3: ${r.error ? msgOf(r.error) : firstLine(r.stderr) || `exit ${r.status}`}`;
  if (!rows) {
    const warn = process.emitWarning;
    try {
      process.emitWarning = () => {};
      const { DatabaseSync } = require('node:sqlite');
      const d = new DatabaseSync(db, { readOnly: true });
      try { rows = d.prepare(sql).all().map((x) => [String(x.key), String(x.value)]); } finally { d.close(); }
    } catch (e) { return { error: `${via}; Node: ${msgOf(e)}` }; } finally { process.emitWarning = warn; }
  }
  const got = new Map(rows);
  const flag = (k) => (got.has(k) ? got.get(k) === 'true' : null);
  return { on: flag(SYNC_KEYS[0]), extensions: flag(SYNC_KEYS[1]) };
}

/* The settings files that list an old extension in remote.SSH.defaultExtensions, which Remote - SSH installs on every
   remote it connects to: [{ file, ids }]. */
function sshDefaults(c) {
  const out = [];
  for (const s of c.settings) {
    if (s.kind === 'keybindings') continue;
    let obj;
    try { obj = plainOf(settingsObject(parseJsonc(readText(s.file)), s.kind)); } catch (_) { continue; }
    const list = obj && typeof obj === 'object' && Array.isArray(obj['remote.SSH.defaultExtensions']) ? obj['remote.SSH.defaultExtensions'] : [];
    const ids = list.filter((id) => typeof id === 'string' && OLD_EXTENSIONS.includes(id.toLowerCase()));
    if (ids.length) out.push({ file: s.file, ids });
  }
  return out;
}

/* What the newest gather recorded (gather.json in the newest backup that has one) is missing now: { record, short,
   pruned, total }, `short` a line per target with what it lacks, `pruned` those whose missing files are of conversations
   Agent Tower deleted (goneClaudePlans), `total` the number of items recorded; null when no gather is recorded. */
function lastGather(c) {
  const record = stamps(c).reverse().map((n) => readJson(path.join(c.mig, n, 'gather.json'))).find(Boolean);
  if (!record) return null;
  const short = [], pruned = [];
  for (const x of record.expects) {
    let m = missingOf(x);
    const gone = goneClaudePlans(x, m);
    if (gone.length) { pruned.push(`${x.what}: ${plural(gone.length, 'file')}`); m = m.filter((rel) => !gone.includes(rel)); }
    if (m.length) short.push(`${x.what} (${x.target}): ${relList(m, 5)}`);
  }
  return { record, short, pruned, total: record.expects.reduce((n, x) => n + x.items.length, 0) };
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* The gather as a whole                                                                                            */

/* Step 1, the backup of every place backupRoots() names, then the gather steps. */
async function doGather(run, { shared }) {
  const { c } = run;
  const roots = backupRoots(c);
  run.say('1. Backup');
  if (run.apply) {
    run.stampDir = newStampDir(c);
    const b = backup(c, run, roots);
    run.say(`  ${run.stampDir}: ${plural(b.roots, 'place')}, ${plural(b.files, 'file')}, ${b.bytes} bytes (${b.linked} unchanged since the last backup, linked)`
      + `${b.unsettled ? `; ${plural(b.unsettled, 'file')} kept changing and ${b.unsettled === 1 ? 'is' : 'are'} held as last read` : ''}`
      + `${b.vanished ? `; ${plural(b.vanished, 'file')} went while being read` : ''}`);
  } else {
    let files = 0, bytes = 0, there = 0;
    for (const r of roots) {
      const st = lstatOr(r);
      if (!st) continue;
      there++;
      if (st.isFile()) { files++; bytes += st.size; }
      for (const e of st.isDirectory() ? walk(r) : []) if (e.type === 'file') { files++; bytes += e.st.size; }
    }
    run.say(`  ${plural(there, 'place')} with ${plural(files, 'file')} (${bytes} bytes) into ${path.join(c.mig, '<stamp>')}; ${plural(roots.length - there, 'place')} recorded as absent`);
  }
  run.stop('backup');
  await gatherSteps(run, { shared });
}

/*
 * The whole gather for one machine, as Agent Tower runs it: the lock, the backup, the steps and their check; the
 * report in the backup as report.txt. With `apply` false it only reads and says what it would do. Resolves to `run`;
 * throws Blocked when another run holds the lock.
 */
async function gatherAll(run, { shared = false } = {}) {
  const { c } = run;
  const release = run.apply ? takeLock(c, run) : () => {};
  try {
    await doGather(run, { shared });
  } finally {
    if (run.apply && run.stampDir) writeAtomic(path.join(run.stampDir, 'report.txt'), `${run.lines.join('\n')}\n`);
    release();
  }
  return run;
}

module.exports = {
  TOWER_ID, OLD_ID, OLD_EXTENSIONS, PLUGIN, TOWER_DATA, CLAUDE_OLD, CODEX_OLD, RESCUE, CHOICES, ENGINES, MACHINE_ENGINES, ENTRY_FILES, LIST_FILES, PLUS_STORAGE, ORPHAN_MARK, SYNC_KEYS,
  Blocked, makeRun, discover, oldPlaces, gatherAll, doGather, gatherSteps, gatherPaths, gatherKeys, keyEdits, newStampDir, lastGather, missingOf, goneClaudePlans,
  gatherEngines, gatherStorage, gatherChoices, mergeMachine,
  backupRoots, backup, heldAsIs, putBack, heldPath, takeLock, stamps, towerPlaces, storagePairs, rescues, isTempWrite, syncState, sshDefaults,
  homeForms, rewritePath, rewriteText, parseJsonc, plainOf, parseLoose, stringValues, applyEdits, removeMember, settingsObject,
  groupOf, copyInto, moveInto, moveAside, walk, sha256, writeAtomic, aliveHere, readChoices, switchState, recordsIn, mergeTables, plural, listOf, relList,
  lstatOr, statOr, isDir, isFile, real, readJson, readText, namesIn, subdirs, join, msgOf,
};
