// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations kept from Claude Code's transcript cleanup.
 *
 * When a claude process has run for a few seconds, and no process sweeping the same Claude Code folder did so in the last
 * day (the modification time of .last-cleanup in that folder says when), it deletes every transcript,
 * projects/<name>/<id>.jsonl, whose modification time is more than cleanupPeriodDays days old (30 by default), and the
 * folder beside it, projects/<name>/<id>/, with all it holds. Only the transcript's modification time counts: not its
 * records' times, not its access time, not the files in its folder. A transcript it keeps still loses each file under
 * <id>/tool-results/, and under the folders directly in it, that is older than the same cutoff; files deeper down, and
 * those under <id>/subagents/, are left. Transcripts of Claude Desktop sessions are exempt.
 *
 * cleanupPeriodDays is read like any other setting: the user's settings, then the project's and the local settings of
 * the folder the process started in, then --settings, each overriding the one before, and the value found is applied
 * to the transcripts of every project. Managed settings can set it as well: the managed-settings.json files, and the
 * MDM policy (on macOS the configuration profile, on Windows the registry value under HKLM) or the value under HKCU,
 * which managed.js reads. A value that is not a whole number of at least 1, or a settings file that fails to parse,
 * stops the cleanup of the processes that read it instead.
 *
 * So the conversations Agent Tower's session list still keeps are given a later modification time before they reach
 * the cutoff: a transcript, or a tool output of a kept transcript, older than the cutoff plus `margin` days (the floor)
 * is set to a little past the floor. Nothing in the file changes, and a newer file is left alone, so back-to-back
 * passes change nothing. The time is kept as old as it can be because Claude Code picks the conversation that
 * `claude --continue` resumes by it: set to now, a kept old conversation would be resumed in place of the one the user
 * last worked in. The step past the floor keeps passes in other windows, made within the day, from moving it again.
 *
 * The retention kept ahead of is the smallest cleanupPeriodDays among every settings file and managed source a process
 * may read for the folder (retentionDays), never later than the one applied, whichever managed source Claude Code
 * picks. Background sessions and transcripts with no message are not kept: the session list does not show them.
 */
const fs = require('fs');
const path = require('path');
const sessions = require('./sessions');
const { managedSources } = require('./managed');

const DAY = 86400000;
/* Claude Code's own retention when no settings file sets one. */
const DEFAULT_DAYS = 30;
/* How long Agent Tower may go without a pass before a kept file is lost: a window has to run one within that time.
   Half the retention when that is shorter, so the floor is never past now. */
const MARGIN_DAYS = 14;
/* How far past the floor a moved file is set: a day, or a quarter of the retention when that is shorter. */
const STEP_MS = DAY;
const TOOL_RESULTS = 'tool-results';
/* The cleanup looks at the files directly under tool-results and under the folders directly in it. */
const TOOL_RESULTS_DEPTH = 1;
/* Up to this many ids are looked for by a stat of each id's transcript in every project folder; for more, every project
   folder is listed once instead. A stat that finds nothing costs about a fifth of listing a project folder of a few
   files. */
const STAT_IDS_MAX = 4;
/* Project folders looked through between two turns of the event loop. */
const FOLDERS_PER_TURN = 256;

/* The folder Claude Code reads this machine's managed settings from. */
function managedDir(platform = process.platform) {
  if (platform === 'darwin') return '/Library/Application Support/ClaudeCode';
  if (platform === 'win32') return 'C:\\Program Files\\ClaudeCode';
  return '/etc/claude-code';
}

/*
 * The settings files a claude process using the Claude Code folder `configDir` may read cleanupPeriodDays from: the
 * user's, the project and local settings of each of `folders` (the folders a process may be started in), and the managed
 * settings file with the files of its drop-in folder.
 */
function settingsFiles({ configDir = sessions.claudeDir(), folders = [], managed = managedDir() } = {}) {
  const out = [path.join(configDir, 'settings.json')];
  for (const f of folders) {
    if (typeof f !== 'string' || !f) continue;
    out.push(path.join(f, '.claude', 'settings.json'), path.join(f, '.claude', 'settings.local.json'));
  }
  if (managed) {
    out.push(path.join(managed, 'managed-settings.json'));
    let names = [];
    try { names = fs.readdirSync(path.join(managed, 'managed-settings.d')).filter((n) => n.endsWith('.json')).sort(); } catch (_) { names = []; }
    for (const n of names) out.push(path.join(managed, 'managed-settings.d', n));
  }
  return out;
}

/* The smallest valid cleanupPeriodDays among `files` and `documents` (managed.js: { settings }), or DEFAULT_DAYS when
   none sets one. */
function retentionDays(files = settingsFiles(), documents = []) {
  let days = null;
  const take = (v) => {
    v = v && typeof v === 'object' ? v.cleanupPeriodDays : undefined;
    if (Number.isInteger(v) && v >= 1 && (days === null || v < days)) days = v;
  };
  for (const f of files) {
    let v;
    try { v = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { continue; }
    take(v);
  }
  for (const d of Array.isArray(documents) ? documents : []) take(d && d.settings);
  return days === null ? DEFAULT_DAYS : days;
}

/* How many days short of the cleanup a kept file is moved, given the margin asked for. */
function marginDays(days, wanted = MARGIN_DAYS) {
  return Math.min(Number.isFinite(wanted) && wanted >= 1 ? wanted : MARGIN_DAYS, days / 2);
}

/* The floor under which a kept file is moved, and the time it is given, for a retention of `days`. */
function timesFor(days, margin = MARGIN_DAYS, now = Date.now()) {
  const floor = now - days * DAY + marginDays(days, margin) * DAY;
  return { floor, given: floor + Math.min(STEP_MS, days * DAY / 4) };
}

/* The Claude Code folder a transcript projects/<name>/<id>.jsonl is in. */
const configDirOf = (file) => path.dirname(path.dirname(path.dirname(file)));

/* The project folders of `configDir`. A name read from a folder is one part of a path, so joining it to the folder's
   path is a concatenation; path.join would cost more than the listing with thousands of folders. */
function projectFolders(configDir) {
  const root = path.join(configDir, 'projects');
  let dirs;
  try { dirs = fs.readdirSync(root, { withFileTypes: true }); } catch (_) { return []; }
  const prefix = root + path.sep;
  return dirs.filter((d) => d.isDirectory() || d.isSymbolicLink()).map((d) => prefix + d.name);
}

/* Whether there is a file at `file`, following a link. */
function isFileAt(file) {
  try { const st = fs.statSync(file, { throwIfNoEntry: false }); return !!st && st.isFile(); } catch (_) { return false; }
}

/*
 * Every transcript of each of `ids` in the project folders `folders` (paths as projectFolders() gives them): a Map from
 * each id to its files, in the order of the folders. A file counts when a stat of <folder>/<id>.jsonl finds a file. Up
 * to STAT_IDS_MAX ids, that stat is made in every folder for every id; for more, each folder is listed once and the stat
 * is made only where a name in it is the transcript name of an id looked for, compared without case, since the file
 * system may not tell case apart. The event loop gets a turn after every FOLDERS_PER_TURN folders.
 */
async function transcriptsOf(ids, folders) {
  const out = new Map();
  for (const id of ids) out.set(id, []);
  const all = [...out.keys()];
  let byName = null;
  if (all.length > STAT_IDS_MAX) {
    byName = new Map();
    for (const id of all) {
      const name = `${id}.jsonl`.toLowerCase();
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(id);
    }
  }
  for (let i = 0; i < folders.length; i++) {
    if (i && i % FOLDERS_PER_TURN === 0) await new Promise((resolve) => setImmediate(resolve));
    const dir = folders[i];
    let asked = all;
    if (byName) {
      let names;
      try { names = fs.readdirSync(dir); } catch (_) { continue; }
      const here = new Set();
      for (const n of names) {
        const of = byName.get(n.toLowerCase());
        if (of) for (const id of of) here.add(id);
      }
      if (!here.size) continue;
      asked = [...here];
    }
    for (const id of asked) {
      const f = `${dir}${path.sep}${id}.jsonl`;
      if (isFileAt(f)) out.get(id).push(f);
    }
  }
  return out;
}

/* The files under a transcript's tool-results folder that the cleanup looks at, with their stats. */
async function toolResults(file, id) {
  const out = [];
  const walk = async (dir, depth) => {
    let entries;
    try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth > 0) await walk(p, depth - 1); continue; }
      try { const st = await fs.promises.stat(p); if (st.isFile()) out.push({ file: p, st }); } catch (_) { /* gone */ }
    }
  };
  await walk(path.join(path.dirname(file), id, TOOL_RESULTS), TOOL_RESULTS_DEPTH);
  return out;
}

/*
 * One pass. `entries` are the conversations to keep, each { id, file } with the transcript's path, or { id, configDir }
 * to keep every transcript of the id in that Claude Code folder (sessions.claudeDir() when neither is given). `days`,
 * when given, is the retention for every folder; otherwise each folder's is read with `folders` (settingsFiles) and
 * `documents`, the managed sources (managed.js; this machine's, read now, when not given).
 * `ours(id)` says whether a conversation was started from Agent Tower's chat page: its program writes transcripts as a
 * `claude -p` run does, and it is kept although it reads as a background session.
 *
 * Resolves to { moved, errors, results }: the count of files given a later time, the count of files that could not be
 * read or changed, and for each transcript { id, file, outcome, moved }, the outcome 'moved', 'fresh' (nothing old
 * enough), 'empty', 'background', 'missing' or 'error'.
 */
async function keep({ entries = [], days = null, folders = [], margin = MARGIN_DAYS, managed = managedDir(), documents, now = Date.now(), ours = () => false } = {}) {
  const out = { moved: 0, errors: 0, results: [] };
  const daysOf = new Map();
  let docs = Array.isArray(documents) ? documents : [];
  if (!Array.isArray(documents) && !(Number.isInteger(days) && days >= 1)) {
    try { docs = await managedSources().read(); } catch (_) { docs = []; }
  }
  const retention = (configDir) => {
    if (Number.isInteger(days) && days >= 1) return days;
    if (!daysOf.has(configDir)) daysOf.set(configDir, retentionDays(settingsFiles({ configDir, folders, managed }), docs));
    return daysOf.get(configDir);
  };
  const seen = new Set();
  /* The entries to keep, with the Claude Code folder each id without a file is looked for in; the ids of a folder are
     looked for together when the first of them is reached. */
  const todo = [];
  const wanted = new Map();
  for (const e of entries) {
    const id = e && typeof e.id === 'string' ? e.id : '';
    if (!sessions.SESSION_ID.test(id)) continue;
    const configDir = e.file ? '' : e.configDir || sessions.claudeDir();
    todo.push({ e, id, configDir });
    if (!configDir) continue;
    if (!wanted.has(configDir)) wanted.set(configDir, new Set());
    wanted.get(configDir).add(id);
  }
  const found = new Map();
  for (const { e, id, configDir } of todo) {
    let files;
    if (!configDir) files = [e.file];
    else {
      if (!found.has(configDir)) found.set(configDir, await transcriptsOf(wanted.get(configDir), projectFolders(configDir)));
      files = found.get(configDir).get(id);
      if (!files.length) { out.results.push({ id, file: '', outcome: 'missing', moved: 0 }); continue; }
    }
    for (const file of files) {
      if (seen.has(file)) continue;
      seen.add(file);
      const r = await keepOne(id, file, timesFor(retention(e.configDir || configDirOf(file)), margin, now), ours);
      out.moved += r.moved;
      out.errors += r.errors;
      out.results.push({ id, file, outcome: r.outcome, moved: r.moved });
    }
  }
  return out;
}

async function keepOne(id, file, { floor, given }, ours) {
  let st;
  try { st = await fs.promises.stat(file); } catch (_) { return { outcome: 'missing', moved: 0, errors: 0 }; }
  if (!st.isFile()) return { outcome: 'missing', moved: 0, errors: 0 };
  const old = [];
  if (st.mtimeMs < floor) old.push({ file, st });
  for (const t of await toolResults(file, id)) if (t.st.mtimeMs < floor) old.push(t);
  if (!old.length) return { outcome: 'fresh', moved: 0, errors: 0 };
  if (!st.size || !sessions.summarize(file)) return { outcome: 'empty', moved: 0, errors: 0 };
  let background = false;
  try { background = sessions.isBackground(file) && ours(id) !== true; } catch (_) { background = true; }
  if (background) return { outcome: 'background', moved: 0, errors: 0 };
  let moved = 0, errors = 0;
  const to = new Date(given);
  for (const o of old) {
    try { await fs.promises.utimes(o.file, o.st.atime, to); moved++; } catch (_) { errors++; }
  }
  return { outcome: moved ? 'moved' : 'error', moved, errors };
}

/*
 * The ids to keep, from the session list's sessionDeletionDue(sourceId) (`due`: id -> when the list deletes that
 * conversation, or null for one it will not delete) and `also`, ids the list keeps that `due` may not hold, such as the
 * pinned, grouped and archived conversations of its store. A conversation the list deletes at `now` or before is left
 * out, and so are `except` (temporary conversations, deleted when closed).
 */
function idsToKeep(due, { also = [], except = [], now = Date.now() } = {}) {
  const out = new Set();
  const skip = new Set(except);
  const due0 = due && typeof due === 'object' ? due : {};
  for (const [id, at] of Object.entries(due0)) {
    if (skip.has(id)) continue;
    if (at === null || at === undefined || (Number.isFinite(at) && at > now)) out.add(id);
  }
  for (const id of also) {
    if (typeof id !== 'string' || skip.has(id)) continue;
    const at = Object.prototype.hasOwnProperty.call(due0, id) ? due0[id] : null;
    if (at === null || at === undefined || (Number.isFinite(at) && at > now)) out.add(id);
  }
  return [...out];
}

module.exports = {
  keep, idsToKeep, retentionDays, settingsFiles, marginDays, timesFor, managedDir, transcriptsOf,
  DAY, DEFAULT_DAYS, MARGIN_DAYS, STEP_MS, TOOL_RESULTS_DEPTH, STAT_IDS_MAX, FOLDERS_PER_TURN,
};
