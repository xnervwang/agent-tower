// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Claude Code's conversations on disk.
 *
 * Claude Code files each conversation as projects/<name>/<session id>.jsonl, where <name> is the path of the folder the
 * conversation started in with every character that is not a letter or a digit replaced by `-`; a name longer than 200
 * characters is cut there and followed by a hash. projects/ is under CLAUDE_CONFIG_DIR when that is set, and under
 * ~/.claude otherwise.
 *
 * A transcript's title comes from its last rename (a custom-title record), else from the last title Claude Code gave it
 * (ai-title), else from its first prompt. A rename counts wherever it is: when the tail holds none, the rename record
 * Claude Code keeps beside the transcript (sidecarTitleOf) names it, and failing that the transcript is read back from
 * the tail's start for one (olderTitles), as Claude Code itself lets no generated title replace a rename. Records of
 * subagents (isSidechain), the ones Claude Code adds for the model only (isMeta) and the messages the user did not type
 * (history.js originOf) are not prompts of the conversation. Its replay is history.js's.
 *
 * The list of a folder is read from the project folders of that folder and of the worktrees Claude Code makes in it
 * (folderProjects), not of the folders below it, under the name Claude Code gives the folder and under the one it gives
 * the folder's real path, since a process started in a folder reached through a symbolic link names its project folder
 * after the real path.
 *
 * What a listing reads of each transcript, and the kind of its session, is kept in the engine's folder for the machine
 * while the transcript keeps its size and modification time (setListFolder, list-store.js), so that an engine started
 * again lists the transcripts that did not change without reading them.
 *
 * Claude Code resumes a conversation only from the project folder of the folder its process starts in, so a
 * conversation continued from another folder has a copy of its transcript in each, and the one it left falls behind.
 * Its row, its title and the transcript read for it are those of the live copy (liveCopy), and its program starts in
 * the folder that copy's project folder is named after (folderOfCopy), not in the one its last record was written in,
 * where its shell may have moved. That folder is the row's folder too, and the folder a list has the conversation by
 * (startFolderOf), as Claude Code files a conversation under the project it started in; a row whose folder is not found
 * from its project folder's name has its last record's.
 *
 * Sessions no person started are told apart by kindOf: `claude -p` runs and `claude --bg` sessions are the list's
 * background rows (listKindOf), and Claude Code's daemon sessions are never listed. The program the engine runs for a
 * chat page writes its transcripts as a `claude -p` run does, entry point sdk-cli and prompts marked as given to the
 * SDK, so a caller says which of those are the user's all the same.
 *
 * Only regular files are read as transcripts: opening anything else under a project folder, such as a named pipe with
 * a transcript's name, could wait for ever. One that cannot be read is left out of the list, and `skipped(file, why)`
 * hears of it once.
 *
 * A row's lastUserAt is when the user last typed a message (byUser): a message another conversation sent through
 * Agent Tower, a notice or a hand-off, the notices the engine sends a conversation, and what a wake-up or a scheduled
 * task sends (chat/src/timer-line.js), do not count, as the chat pages count them (chat/src/notices.js). A supervisor's message for the user counts as the user's.
 *
 * Every Claude Code process that has a conversation open keeps a file in the sessions folder, <pid>.json, naming its
 * session id and, where the system gives one, the start time of the process (procStart; on Linux the clock ticks since
 * boot of /proc/<pid>/stat). A conversation named in the file of a live process is open in that process (a terminal or
 * Claude Code's own panel) and is not started again here: two processes writing one transcript interleave their
 * records. A live process whose start time is not the one in the file is a later process given the same pid, and the
 * conversation is not open in it. The file's entry point and session kind say what the process is (placeOf), and its
 * status whether a turn runs in it or it waits for the user, and for what (turnOf). A terminal is named by what its
 * process's environment says: its tmux or screen session, VS Code's terminal, else its device; on Windows, which gives
 * neither, by the programs above the process (windowsAncestry): Windows Terminal, VS Code's terminal or a console
 * window. The hover lines also say how long the process has run (its record's startedAt). watchOpen() hears when the
 * processes that have conversations open change: a record written or removed, or a process gone without removing its
 * record. When the processes that have a conversation open run copies of its transcript in different project folders,
 * copyNotes() says which of them is the old one (copiesOf).
 *
 * A row's lastReplyAt is when the conversation last answered: the last assistant record that does not ask for tools, so
 * that a turn still at work does not count as answered before it ends, in the last turn that did not end with a quiet
 * reply, a dash or [[quiet]] after its last tool call, which the page hides (quiet-reply.js). A tail of quiet turns
 * only, and one that holds no whole message, are read again further back (LONG_TAIL_BYTES). `saidAt` is the last reply
 * of any kind.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { userText, NOTICE_HEAD } = require('./mapper');
const { unwrapPastes } = require('./attachments');
const { startOf, sameStart, isAlive: processAlive, descendsFrom } = require('./processes');
const { claudeRecordElsewhere } = require('./machine');
const history = require('./history');
const { messageFrom } = require('../../message-line');
const supervisorLine = require('../../supervisor-line');
const { isNotice, splitEnd } = require('../../../chat/src/notices');
const { isTimerMessage } = require('../../../chat/src/timer-line');
const { lastShownReplyAt, asksForTools } = require('./quiet-reply');
const { createListStore, TEXT_MAX } = require('./list-store');

const { originOf, shownText } = history;

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME_MAX = 200;
const HEAD_BYTES = 65536;
const TAIL_BYTES = 256 * 1024;
/* How far back a transcript whose tail holds quiet turns only is read for the reply before them. */
const LONG_TAIL_BYTES = 4 << 20;
const MAX_PROMPT = 200;
/* A first record longer than HEAD_BYTES, such as one with a large attachment, is read up to this much. */
const KIND_BYTES = 1 << 20;
const SDK = /^sdk-(?:cli|ts|py)$/;
const BACKGROUND = new Set(['bg', 'daemon', 'daemon-worker', 'sdk']);
/* The first version that marks a typed prompt with origin.kind "human"; older transcripts mark no prompt. */
const HUMAN_ORIGIN_FROM = [2, 1, 234];
/* A transcript that has no prompt yet is taken as settled once it has not changed for this long. */
const SETTLED_MS = 10000;

const claudeDir = (env = process.env) => env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
/* claudeDir as an absolute path, to tell whether two environments keep their conversations in the same folder. */
const homeOf = (env) => path.resolve(claudeDir(env));
const projectsDir = (env) => path.join(claudeDir(env), 'projects');
const fold = (t, platform = process.platform) => (platform === 'win32' || platform === 'darwin' ? t.toLowerCase() : t);
const parse = (l) => { try { return JSON.parse(l); } catch (_) { return null; } };
const timeOf = (rec) => { const t = rec && Date.parse(rec.timestamp); return t > 0 ? t : 0; };
const isMessage = (rec) => !!rec && (rec.type === 'user' || rec.type === 'assistant') && rec.isSidechain !== true && !rec.isMeta;
const contentOf = (rec) => rec && rec.message ? rec.message.content : undefined;
/* A message the user typed; the note an interrupted turn leaves and the notice of a finished background task look like
   one and are not. */
const isTyped = (rec) => isMessage(rec) && originOf(rec) === 'typed' && !!userText(contentOf(rec)).trim();
/* Words that reach a conversation as a typed message without the user typing them, in builds that mark neither:
   another session's message and a task's end notice. */
const NOT_TYPED_HEADS = ['<cross-session-message', '<task-notification'];
/* Whether the text of a message is one the user did not type: a message from another conversation (src/message-line.js),
   a notice or a hand-off (chat/src/notices.js), a notice the engine sent (mapper.js NOTICE_HEAD), or a message a
   wake-up or a scheduled task sent (chat/src/timer-line.js). A notice the program joined with what came after it is
   judged by the words after its end line (splitEnd). */
function notByUser(text) {
  const t = String(text == null ? '' : text).replace(/^\s+/, '');
  const notice = isNotice(t) || t.startsWith(NOTICE_HEAD);
  const after = notice ? splitEnd(t)[1] : '';
  if (after) return notByUser(after);
  return !!messageFrom(t) || notice || isTimerMessage(t) || NOT_TYPED_HEADS.some((h) => t.startsWith(h));
}
/* Whether the text of a typed message is the user's own words. */
const byUser = (text) => !!String(text == null ? '' : text).trim() && !notByUser(text);
const isUsers = (rec) => isTyped(rec) && byUser(userText(contentOf(rec)));
/* The Git branch a record was written on, as Claude Code records it (gitBranch), or ''. Claude Code writes "HEAD" both
   for a detached head and for a folder that is in no repository at all, which names no branch. */
const BRANCH_MAX = 200;
function branchOf(rec) {
  const b = rec && typeof rec.gitBranch === 'string' ? rec.gitBranch.trim() : '';
  return b && b !== 'HEAD' && !/[\u0000-\u001f]/.test(b) ? b.slice(0, BRANCH_MAX) : '';
}
/* The name of the Claude Code worktree a conversation in `cwd` runs in, when `cwd` is in one of `folder`'s:
   <folder>/.claude/worktrees/<name>, or a folder below it. '' otherwise. */
function worktreeOf(cwd, folder, platform = process.platform) {
  if (!cwd || !folder || !inside(cwd, folder, platform)) return '';
  const P = platform === 'win32' ? path.win32 : path.posix;
  const parts = P.relative(folder, cwd).split(/[\\/]+/);
  return parts.length >= 3 && parts[0] === '.claude' && parts[1] === 'worktrees' && parts[2] ? parts[2].slice(0, 100) : '';
}

function projectName(cwd) {
  return String(cwd || '').replace(/[^a-zA-Z0-9]/g, '-');
}

/*
 * The project folders of the projects folder `root`, as readdirSync gives them: { dirs: [name], view(platform) }, the
 * names of its folders and links in the order read, and view() those names folded for `platform`, { list: [{ name,
 * key }], byKey: Map of folded name to [name], byBase: Map of a folded name to the [name] of each project folder whose
 * folded name is it followed by WORKTREES_NAME and more, at, the position of each name in `list` }. Every lookup of a
 * transcript and every open conversation of a listing
 * asks for them, and the folder holds thousands, so they are kept per root and read again only once the folder's
 * modification time is another, as a project folder added or removed changes it. A reading made less than MTIME_SLACK_MS
 * after that time is not kept for the next ask: a file system that keeps whole seconds would not change the time for a
 * project folder added later in the same second. null when the folder cannot be read.
 */
const MTIME_SLACK_MS = 2000;
const ROOTS_KEPT = 16;
/* What Claude Code puts between a folder's project name and the name of a worktree it made in that folder. */
const WORKTREES_NAME = '--claude-worktrees-';
const rootsSeen = new Map();
function rootFolders(root) {
  let st;
  try { st = fs.statSync(root); } catch (_) { rootsSeen.delete(root); return null; }
  const had = rootsSeen.get(root);
  if (had && had.trusted && had.mtimeMs === st.mtimeMs) return had;
  let entries;
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch (_) { rootsSeen.delete(root); return null; }
  const dirs = entries.filter((e) => e.isDirectory() || e.isSymbolicLink()).map((e) => e.name);
  const views = new Map();
  const view = (platform) => {
    const k = fold('A', platform);
    if (!views.has(k)) {
      const list = dirs.map((name) => ({ name, key: fold(name, platform) }));
      const byKey = new Map(), byBase = new Map(), at = new Map();
      const add = (m, key, name) => { if (m.has(key)) m.get(key).push(name); else m.set(key, [name]); };
      list.forEach((e, i) => {
        at.set(e.name, i);
        add(byKey, e.key, e.name);
        /* A worktree's own worktrees have the name of each folder above them in theirs. */
        for (let j = e.key.indexOf(WORKTREES_NAME); j >= 0; j = e.key.indexOf(WORKTREES_NAME, j + 1)) add(byBase, e.key.slice(0, j), e.name);
      });
      views.set(k, { list, byKey, byBase, at });
    }
    return views.get(k);
  };
  const out = { mtimeMs: st.mtimeMs, trusted: Date.now() - st.mtimeMs >= MTIME_SLACK_MS, dirs, view };
  if (!had && rootsSeen.size >= ROOTS_KEPT) rootsSeen.delete(rootsSeen.keys().next().value);
  rootsSeen.set(root, out);
  return out;
}
/* How many project folders the roots read so far hold. */
const projectsKnown = () => [...rootsSeen.values()].reduce((n, r) => n + r.dirs.length, 0);

function projectFolders(cwd, { env = process.env, platform = process.platform } = {}) {
  const name = fold(projectName(cwd), platform);
  if (!name) return [];
  const root = projectsDir(env);
  const r = rootFolders(root);
  if (!r) return [];
  const v = r.view(platform);
  const names = name.length <= NAME_MAX ? v.byKey.get(name) || [] : v.list.filter((e) => e.key.startsWith(name.slice(0, NAME_MAX) + '-')).map((e) => e.name);
  return names.map((n) => path.join(root, n));
}

/* `folder` and its real path where that differs, each once. */
function aliasesOf(folder, realpath = fs.realpathSync.native || fs.realpathSync) {
  const out = [String(folder)];
  try { const r = realpath(folder); if (r && r !== folder) out.push(r); } catch (_) { /* not there */ }
  return out;
}

/* `dir` as inside() compares it: normalized, without a separator at its end, folded on Windows and macOS. Two folders
   are the same folder when their keys are equal. */
function folderKey(dir, platform = process.platform) {
  const P = platform === 'win32' ? path.win32 : path.posix;
  let s = P.normalize(String(dir));
  if (platform === 'win32') s = s.replace(/\//g, '\\');
  return fold(s.length > 1 ? s.replace(/[\\/]+$/, '') : s, platform);
}

/* Whether `dir` is `folder` or below it, by name; case-insensitive on Windows and macOS. */
function inside(dir, folder, platform = process.platform) {
  if (!dir || !folder) return false;
  const P = platform === 'win32' ? path.win32 : path.posix;
  const d = folderKey(dir, platform), f = folderKey(folder, platform);
  return d === f || d.startsWith(f.endsWith(P.sep) ? f : f + P.sep);
}

/*
 * The project folders that may hold conversations started in `folder` itself or in one of the worktrees Claude Code
 * makes in it (<folder>/.claude/worktrees/<name>, worktreeOf): the one named after it and those whose names start with
 * that name and WORKTREES_NAME, for the folder and for its real path. The folders below it are not looked in: a folder
 * such as a home folder holds thousands of projects below it, which its window does not open. A name longer than
 * NAME_MAX is cut there and followed by a hash, which says nothing of what was cut, so for such a folder every project
 * folder whose name starts with the cut name and a dash is taken, and the transcripts' own folder tells them apart
 * (`cut` true on those entries). [{ dir, folder, cut? }], `folder` the form of the path its name is from.
 */
function folderProjects(folder, { env = process.env, platform = process.platform, realpath, below = false } = {}) {
  const root = projectsDir(env);
  const r = rootFolders(root);
  if (!r) return [];
  const v = r.view(platform);
  const entries = v.list;
  const out = [];
  /* The folders taken so far, by name: a home's .claude folder holds thousands of projects below it. */
  const taken = new Set();
  for (const form of aliasesOf(folder, realpath)) {
    const name = fold(projectName(form), platform);
    if (!name || /^-+$/.test(name)) continue;
    const head = name.slice(0, NAME_MAX);
    const cut = name.length > NAME_MAX;
    /* The folder's own project and its worktrees' are looked up by name, in the order read; a cut name and the folders
       below are matched against every name. */
    const named = cut || below ? null : [...(v.byKey.get(name) || []), ...(v.byBase.get(name) || [])].sort((a, b) => v.at.get(a) - v.at.get(b));
    for (const e of named ? named.map((n) => entries[v.at.get(n)]) : entries) {
      if (taken.has(e.name)) continue;
      const n = e.key;
      const match = cut ? n.startsWith(head + '-') : n === name || n.startsWith(name + (below ? '-' : WORKTREES_NAME));
      if (match) { taken.add(e.name); out.push({ dir: path.join(root, e.name), folder: form, ...(cut ? { cut: true } : {}) }); }
    }
  }
  return out;
}

/* Opens `file` for reading when it is a regular file, and throws otherwise: a named pipe is opened without waiting for
   a writer, and then refused. */
function openRegular(file) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
  let regular = false;
  try { regular = fs.fstatSync(fd).isFile(); } catch (_) { regular = false; }
  if (!regular) {
    try { fs.closeSync(fd); } catch (_) { /* closed */ }
    throw Object.assign(new Error(`${file} is not a regular file`), { code: 'ENOTREG' });
  }
  return fd;
}

/* The files a listing left out, each told once to its `skipped(file, why)`. */
const skippedFiles = new Set();
function tellSkipped(skipped, file, why) {
  if (typeof skipped !== 'function' || skippedFiles.has(file)) return;
  if (skippedFiles.size >= 500) skippedFiles.delete(skippedFiles.values().next().value);
  skippedFiles.add(file);
  try { skipped(file, why); } catch (_) { /* the caller's own */ }
}

/* The transcript named `n` in `dir` as a listing has it, { id, file, mtimeMs, size }, or null for a name that is not a
   transcript's, a file gone meanwhile, and one that is not a regular file, which `skipped` hears of. */
function transcriptEntry(dir, n, skipped) {
  if (!n.endsWith('.jsonl') || !SESSION_ID.test(n.slice(0, -6))) return null;
  const file = path.join(dir, n);
  let st;
  try { st = fs.statSync(file); } catch (e) { if (e && e.code !== 'ENOENT') tellSkipped(skipped, file, `it cannot be read (${e.code || e.message})`); return null; }
  if (!st.isFile()) { tellSkipped(skipped, file, 'it is not a regular file'); return null; }
  return { id: n.slice(0, -6), file, mtimeMs: st.mtimeMs, size: st.size };
}

/* The transcripts in `dirs`: [{ id, file, mtimeMs, size }], most recently written first. `skipped(file, why)` hears
   once of each one left out. */
function transcriptsIn(dirs, { skipped } = {}) {
  const out = [];
  for (const dir of dirs) {
    let names;
    try { names = fs.readdirSync(dir); } catch (_) { continue; }
    for (const n of names) { const t = transcriptEntry(dir, n, skipped); if (t) out.push(t); }
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

/*
 * The projects folders a live watch keeps (transcript-index.js), by path: { watchers, gen }, `gen` going up with each
 * change that could add a transcript anywhere in the folder. While one is kept, a session id whose transcript none of
 * its project folders holds is not looked for in each of them again (transcriptOf()): the miss is kept, with the
 * folder's reading (rootFolders()) and `gen` of that time, until the watch hears of that transcript (heard()), of a
 * project folder or the index reads the folder in full (changed()), the folder's own modification time changes, or the
 * watch goes (dispose()). With no watch, every look reads every project folder.
 */
const watchedRoots = new Map();
const misses = new Map();
const MISSES_KEPT = 2000;
function keepWatched(root) {
  const key = String(root || '');
  let w = watchedRoots.get(key);
  if (!w) { w = { watchers: 0, gen: 0 }; watchedRoots.set(key, w); }
  w.watchers++;
  let gone = false;
  return {
    /* A transcript at `file` was made, changed or removed: a miss of its id is looked for again. */
    heard(file) {
      const n = path.basename(String(file || ''));
      if (n.endsWith('.jsonl')) misses.delete(`${key}\0${n.slice(0, -6)}`);
    },
    /* A project folder was made, changed or removed, or the folder was read in full: every miss is looked for again. */
    changed() { w.gen++; },
    dispose() {
      if (gone) return;
      gone = true;
      w.gen++;
      if (--w.watchers <= 0 && watchedRoots.get(key) === w) watchedRoots.delete(key);
    },
  };
}

/*
 * The transcript of `sessionId`. With `cwd`, the one a program started in `cwd` resumes when there is one: the one in
 * the project folder of the real path of `cwd`, else of `cwd` as given. Otherwise the live one of its copies
 * (liveCopy), looked for in every project folder unless a watch of the projects folder keeps a miss (keepWatched()).
 */
function transcriptOf(sessionId, { cwd = '', env = process.env, platform = process.platform, realpath } = {}) {
  if (!SESSION_ID.test(String(sessionId || ''))) return '';
  const file = `${sessionId}.jsonl`;
  for (const form of cwd ? aliasesOf(cwd, realpath).reverse() : []) {
    for (const dir of projectFolders(form, { env, platform })) {
      if (fs.existsSync(path.join(dir, file))) return path.join(dir, file);
    }
  }
  const root = projectsDir(env);
  const r = rootFolders(root);
  if (!r) return '';
  const w = watchedRoots.get(root);
  const key = `${root}\0${sessionId}`;
  const miss = w ? misses.get(key) : null;
  if (miss && miss.w === w && miss.gen === w.gen && miss.r === r) return '';
  const found = [];
  for (const n of r.dirs) {
    const p = path.join(root, n, file);
    try { if (fs.statSync(p).isFile()) found.push(p); } catch (_) { /* not in this one */ }
  }
  misses.delete(key);
  if (!found.length && w) {
    if (misses.size >= MISSES_KEPT) misses.delete(misses.keys().next().value);
    misses.set(key, { w, gen: w.gen, r });
  }
  return liveCopy(found);
}

/*
 * Which of the copies `files` of one conversation's transcript is the one it goes on in. Claude Code resumes a
 * conversation only from the project folder named after the real path of the folder its process starts in, and
 * appends there; it looks in no other project folder and moves no copy (Claude Code 2.1.347: `--resume <id>` started
 * in a folder whose project folder has no such transcript says "No conversation found with session ID", from a folder
 * below the project's too). A conversation continued from another folder keeps a copy in each project folder, and the
 * one it left falls behind; a program started on the folder of that copy goes on from it. The live copy is the one
 * whose newest record is the latest (newestBefore, read back from the end, so that a large transcript is not read
 * whole); copies whose newest records are as late, or that have none, go by modification time. A rename appended
 * without a time and a copy of the files change a modification time, not a record's time. The newest time is kept per
 * file while its size and modification time stay the same.
 */
const newestSeen = new Map();
function newestOf(file) {
  let st;
  try { st = fs.statSync(file); } catch (_) { return { at: -Infinity, mtimeMs: -Infinity }; }
  const key = String(file);
  const had = newestSeen.get(key);
  if (had && had.size === st.size && had.mtimeMs === st.mtimeMs) return had;
  const t = newestBefore(file, Infinity);
  const out = { size: st.size, mtimeMs: st.mtimeMs, at: Number.isFinite(t) ? t : -Infinity };
  if (!had && newestSeen.size >= 500) newestSeen.delete(newestSeen.keys().next().value);
  newestSeen.set(key, out);
  return out;
}
function liveCopy(files) {
  const list = (Array.isArray(files) ? files : []).filter((f) => typeof f === 'string' && f);
  if (list.length < 2) return list[0] || '';
  let best = '', most = null;
  for (const f of list) {
    const n = newestOf(f);
    if (!most || n.at > most.at || (n.at === most.at && n.mtimeMs > most.mtimeMs)) { best = f; most = n; }
  }
  return best;
}

/*
 * The ids that have a transcript in more than one project folder of the Claude Code folder of `env`: a Map of id to the
 * paths of its copies. A project folder's names are read again only once its modification time changed, as a
 * transcript added or removed changes it, and the whole is taken again at most every COPIES_MS.
 */
const COPIES_MS = 5000;
const copyIndexes = new Map();
function duplicatesOf({ env = process.env, now = Date.now } = {}) {
  const root = projectsDir(env);
  let ix = copyIndexes.get(root);
  if (ix && now() - ix.at < COPIES_MS) return ix.dup;
  if (!ix) { ix = { at: 0, dirs: new Map(), dup: new Map() }; copyIndexes.set(root, ix); }
  const r = rootFolders(root);
  const seen = new Set();
  const byId = new Map();
  for (const name of r ? r.dirs : []) {
    const dir = path.join(root, name);
    let st;
    try { st = fs.statSync(dir); } catch (_) { continue; }
    seen.add(name);
    let d = ix.dirs.get(name);
    if (!d || d.mtimeMs !== st.mtimeMs) {
      let names = [];
      try { names = fs.readdirSync(dir); } catch (_) { names = []; }
      d = { mtimeMs: st.mtimeMs, ids: names.filter((n) => n.endsWith('.jsonl') && SESSION_ID.test(n.slice(0, -6))).map((n) => n.slice(0, -6)) };
      ix.dirs.set(name, d);
    }
    for (const id of d.ids) {
      const f = path.join(dir, `${id}.jsonl`);
      if (byId.has(id)) byId.get(id).push(f); else byId.set(id, [f]);
    }
  }
  for (const k of [...ix.dirs.keys()]) if (!seen.has(k)) ix.dirs.delete(k);
  ix.dup = new Map([...byId].filter(([, l]) => l.length > 1));
  ix.at = now();
  return ix.dup;
}

/* The listing entry of transcript `file`, { id, file, mtimeMs, size }, as transcriptsIn() gives it, or null. */
const entryOf = (file, skipped) => transcriptEntry(path.dirname(String(file || '')), path.basename(String(file || '')), skipped);

/*
 * The folder a program has to start in to go on in transcript `file`, <config>/projects/<name>/<id>.jsonl: the one whose
 * real path the project folder's name is made from (projectName), as Claude Code resumes it from that project folder
 * only. `hints` are folders tried first, each with the folders above it: the folder a page asked for, and those the
 * transcript's last and first records were written in. A record names the folder its process's shell was in then,
 * which can be below the project's folder or another folder altogether. Failing those, the name is read back into a
 * path (fromProjectName). '' when no folder is found, as for a name Claude Code cut short (NAME_MAX).
 */
function folderOfCopy(file, { hints = [], platform = process.platform, realpath = fs.realpathSync.native || fs.realpathSync, read } = {}) {
  const name = copyName(file, platform);
  if (!name) return '';
  return fromHints(name, hints, { platform, realpath }) || fromProjectName(name, { platform, read });
}
/* The name of the project folder of transcript `file`, folded, or '' for one no folder can be found from. */
function copyName(file, platform) {
  const name = fold(path.basename(path.dirname(String(file || ''))), platform);
  return name && name.length <= NAME_MAX ? name : '';
}
/* The first of `hints`, or of the folders above one, whose real path projectName() makes `name`; ''. */
function fromHints(name, hints, { platform = process.platform, realpath = fs.realpathSync.native || fs.realpathSync } = {}) {
  const P = platform === 'win32' ? path.win32 : path.posix;
  const named = (dir) => {
    try { const r = realpath(dir); return fold(projectName(r), platform) === name && fs.statSync(r).isDirectory(); } catch (_) { return false; }
  };
  const tried = new Set();
  for (const h of Array.isArray(hints) ? hints : []) {
    if (typeof h !== 'string' || !h || !P.isAbsolute(h)) continue;
    for (let d = P.normalize(h); !tried.has(d); d = P.dirname(d)) {
      tried.add(d);
      if (named(d)) return d;
    }
  }
  return '';
}

/*
 * folderOfCopy() kept per project folder: a list asks it for hundreds of rows, and every transcript of a project folder
 * starts in the same folder. A folder kept is checked to be a folder still each time. For a project folder whose
 * folder was not found, the hints are tried again each time, as they cost a few lookups of their own paths, while the
 * walk down from the root (fromProjectName), which reads folders that can hold a hundred thousand entries, is made
 * again only once the project folder's modification time is another (a transcript added to it or removed) or
 * START_RECHECK_MS after the last walk; a time that was less than MTIME_SLACK_MS old at the walk is not relied on.
 * As many project folders are kept as the roots read hold (rootFolders), START_KEPT at least.
 */
const START_RECHECK_MS = 10 * 60 * 1000;
const START_KEPT = 4096;
const startFolders = new Map();
function startFolderOf(file, { hints = [], platform = process.platform, realpath, read, now = Date.now } = {}) {
  const key = path.dirname(String(file || ''));
  const had = startFolders.get(key);
  const there = (d) => { try { return fs.statSync(d).isDirectory(); } catch (_) { return false; } };
  if (had && had.folder && there(had.folder)) return had.folder;
  const name = copyName(file, platform);
  let folder = name ? fromHints(name, hints, { platform, realpath }) : '';
  let missing = null;
  if (name && !folder) {
    let changed = -1;
    try { changed = fs.statSync(key).mtimeMs; } catch (_) { changed = -1; }
    const m = had && had.missing;
    if (m && m.trusted && m.mtimeMs === changed && now() - m.at < START_RECHECK_MS) missing = m;
    else {
      folder = fromProjectName(name, { platform, read });
      if (!folder) missing = { mtimeMs: changed, at: now(), trusted: Date.now() - changed >= MTIME_SLACK_MS };
    }
  }
  if (!had && startFolders.size >= Math.max(START_KEPT, projectsKnown() + 256)) startFolders.delete(startFolders.keys().next().value);
  startFolders.set(key, { folder, missing });
  return folder;
}

/*
 * The folder whose path projectName() makes `name`, found by reading the folders down from the root whose names go on
 * matching it, WALK_MAX folders at most; '' when none does. A name can stand for several paths, as `-` stands for the
 * separator and for every other character that is not a letter or a digit (`a-b` and `a/b`): the first one found, in
 * the order of each folder's names, is given. Links are not followed, as a program names its project folder after a
 * real path. Compared folded on Windows and macOS. projectName() turns each character into one, so a child's name
 * only has to be looked up for the parts of `name` that end where it has a `-` (childFolders).
 */
const WALK_MAX = 64;
const readFolder = (d) => fs.readdirSync(d, { withFileTypes: true });
function fromProjectName(name, { platform = process.platform, read } = {}) {
  const want = fold(String(name || ''), platform);
  const P = platform === 'win32' ? path.win32 : path.posix;
  const drive = /^([a-z])--/i.exec(want);
  const roots = platform === 'win32' ? (drive ? [`${drive[1].toUpperCase()}:\\`] : []) : want.startsWith('-') ? ['/'] : [];
  let reads = 0;
  const walk = (dir) => {
    if (reads >= WALK_MAX) return '';
    reads++;
    const kids = read ? childFolders(dir, read, platform) : childFoldersNow(dir, platform);
    if (!kids) return '';
    /* The name projectName() makes of `dir` with a separator after it, which every child's begins with. */
    const head = fold(projectName(P.join(dir, '-')), platform).slice(0, -1);
    if (!want.startsWith(head)) return '';
    const rest = want.slice(head.length);
    const found = [];
    for (let j = 1; j <= rest.length; j++) {
      if (j < rest.length && rest[j] !== '-') continue;
      const names = kids.get(rest.slice(0, j));
      if (names) found.push(...names);
    }
    for (const n of found.sort()) {
      const child = P.join(dir, n);
      if (head + fold(projectName(n), platform) === want) return child;
      const deeper = walk(child);
      if (deeper) return deeper;
    }
    return '';
  };
  for (const r of roots) { const found = walk(r); if (found) return found; }
  return '';
}
/* The folders in `dir` as read by `read`, by the name projectName() makes of each, folded: a Map of that name to
   [folder name]; null when `dir` cannot be read. */
function childFolders(dir, read, platform) {
  let entries;
  try { entries = read(dir); } catch (_) { return null; }
  const out = new Map();
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const k = fold(projectName(e.name), platform);
    if (out.has(k)) out.get(k).push(e.name); else out.set(k, [e.name]);
  }
  return out;
}
/* childFolders() with the file system's own reading, kept until the event loop's next turn: the rows of one listing
   look for the folders of many project folders in the same folders above them (all of a system's temporary folder,
   say), which is then read once for the listing. */
let foldersThisTurn = null;
function childFoldersNow(dir, platform) {
  if (!foldersThisTurn) {
    foldersThisTurn = new Map();
    const t = setImmediate(() => { foldersThisTurn = null; });
    if (t && typeof t.unref === 'function') t.unref();
  }
  const key = `${fold('A', platform)}\0${dir}`;
  if (!foldersThisTurn.has(key)) foldersThisTurn.set(key, childFolders(dir, readFolder, platform));
  return foldersThisTurn.get(key);
}

/*
 * Every copy of `sessionId`'s transcript in the Claude Code folder of `env`: a conversation continued from another
 * folder has one in the project folder of each. [<project folder>/<id>.jsonl], one for each project folder that holds
 * that file or the folder beside it (<id>/, its subagents' and tools' files), the file named even where only the folder
 * is left; links are not followed.
 */
function transcriptCopies(sessionId, { env = process.env } = {}) {
  if (!SESSION_ID.test(String(sessionId || ''))) return [];
  const r = rootFolders(projectsDir(env));
  if (!r) return [];
  const out = [];
  const there = (p) => { try { fs.lstatSync(p); return true; } catch (_) { return false; } };
  for (const name of r.dirs) {
    const file = path.join(projectsDir(env), name, `${sessionId}.jsonl`);
    if (there(file) || there(file.slice(0, -6))) out.push(file);
  }
  return out;
}

/* The words of a message without the line that names who sent it: another conversation (src/message-line.js), or a
   supervisor that passed it on for the user (src/supervisor-line.js). */
function wordsOf(text) {
  const t = String(text == null ? '' : text);
  const peer = messageFrom(t.replace(/^\s+/, ''));
  return peer ? peer.body : supervisorLine.bodyOf(t);
}

/* The words a typed record gives the conversation for a title: of a message from another conversation, or of one a
   supervisor passed on, the message without its first line (wordsOf); none from a notice. A paste in a text block
   counts as its text, without the marks Claude Code keeps it in (attachments.js unwrapPastes()), as Claude Code's
   panel names a conversation. */
function promptOf(rec) {
  const content = contentOf(rec);
  const text = userText(content);
  if (!messageFrom(text.replace(/^\s+/, '')) && !byUser(text)) return '';
  const words = userText(Array.isArray(content) ? content.map((b) => (b && b.type === 'text' ? { ...b, text: unwrapPastes(b.text) } : b)) : unwrapPastes(content));
  const line = wordsOf(words).replace(/<[^>]+>[^<]*<\/[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return line.length > MAX_PROMPT ? line.slice(0, MAX_PROMPT - 1) + '…' : line;
}

/*
 * The last custom-title and ai-title records before byte `end` of the transcript open as `fd`, read back from there
 * OLDER_SCAN_MAX bytes at most: { custom, ai }. Kept per file while it is the same file and has not shrunk, since a
 * transcript only grows and what lies before `end` does not change.
 */
const OLDER_SCAN_MAX = 16 * 1024 * 1024;
const OLDER_CHUNK = 1024 * 1024;
const olderSeen = new Map();
/* The last custom-title and ai-title of the bytes from `from` back to `to`, a custom title ending the search. A piece
   is split into lines only when its bytes name a title (CUSTOM_MARK, AI_MARK), which most pieces of a long transcript
   do not. */
const CUSTOM_MARK = Buffer.from('"type":"custom-title"');
const AI_MARK = Buffer.from('"type":"ai-title"');
function titlesBack(fd, from, to) {
  const out = { custom: '', ai: '' };
  let pos = from, carry = Buffer.alloc(0);
  while (pos > to && !out.custom) {
    const len = Math.min(OLDER_CHUNK, pos - to);
    const b = Buffer.alloc(len);
    const n = fs.readSync(fd, b, 0, len, pos - len);
    pos -= len;
    let text = Buffer.concat([b.subarray(0, n), carry]);
    /* The bytes before the first line end finish a line that began in the piece before. */
    if (pos > to) {
      const cut = text.indexOf(10);
      if (cut < 0) { carry = text; continue; }
      carry = text.subarray(0, cut);
      text = text.subarray(cut + 1);
    } else carry = Buffer.alloc(0);
    if (text.indexOf(CUSTOM_MARK) < 0 && (out.ai || text.indexOf(AI_MARK) < 0)) continue;
    const lines = text.toString('utf8').split('\n');
    for (let i = lines.length - 1; i >= 0 && !out.custom; i--) {
      const l = lines[i];
      if (!l || l[0] !== '{') continue;
      if (l.includes('"type":"custom-title"')) { const r = parse(l); if (r && typeof r.customTitle === 'string' && r.customTitle.trim()) out.custom = r.customTitle.trim(); }
      else if (!out.ai && l.includes('"type":"ai-title"')) { const r = parse(l); if (r && typeof r.aiTitle === 'string' && r.aiTitle.trim()) out.ai = r.aiTitle.trim(); }
    }
  }
  return out;
}
/*
 * What olderTitles() found is also kept in a file of the engine's folder (setOlderFile), so that an engine started
 * again reads back only what each long transcript gained since: the file is read once, at the
 * first read back after it is named, and written OLDER_SAVE_MS after a change, with what other processes wrote in it
 * meanwhile kept. It is { format: OLDER_FORMAT, files: { <transcript>: { ino, dev, end, custom, ai } } }.
 *
 * A file whose `format` is above OLDER_FORMAT, as a later build would write it, is only read: its entries of the shape
 * this build keeps are read, and it is never written. Builds before this one take any other format as empty and write
 * theirs over it, so a later format is to be written to a file of another name, leaving this one to the format it has.
 */
const OLDER_KEPT = 20000;
const OLDER_SAVE_MS = 2000;
const OLDER_FORMAT = 1;
const older = { file: '', loaded: false, timer: null };
const olderEntry = (v) => !!v && typeof v === 'object' && Number.isFinite(v.end) && v.end >= 0 && typeof v.custom === 'string' && typeof v.ai === 'string'
  && (typeof v.ino === 'number' || typeof v.ino === 'string') && (typeof v.dev === 'number' || typeof v.dev === 'string');
/* The entries of the file, and whether it is of a later format (`newer`); none for a file that does not read. */
function readOlderFile(file) {
  let d = null;
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return { files: {}, newer: false }; }
  if (!d || typeof d !== 'object') return { files: {}, newer: false };
  const newer = typeof d.format === 'number' && d.format > OLDER_FORMAT;
  const files = (newer || d.format === OLDER_FORMAT) && d.files && typeof d.files === 'object' && !Array.isArray(d.files) ? d.files : {};
  return { files, newer };
}
function setOlderFile(file) {
  if (older.file === String(file || '')) return;
  older.file = String(file || '');
  older.loaded = false;
}
function loadOlder() {
  if (older.loaded || !older.file) return;
  older.loaded = true;
  for (const [k, v] of Object.entries(readOlderFile(older.file).files)) if (!olderSeen.has(k) && olderEntry(v)) olderSeen.set(k, v);
}
function saveOlder() {
  if (!older.file) return;
  const kept = readOlderFile(older.file);
  if (kept.newer) return;
  const files = { ...kept.files };
  for (const [k, v] of olderSeen) files[k] = v;
  const keys = Object.keys(files);
  for (const k of keys.slice(0, Math.max(0, keys.length - OLDER_KEPT))) delete files[k];
  try {
    fs.mkdirSync(path.dirname(older.file), { recursive: true });
    require('../../files').writeAtomic(older.file, JSON.stringify({ format: OLDER_FORMAT, files }));
  } catch (_) { /* read back again next time */ }
}
function flushOlder() {
  if (!older.timer) return;
  clearTimeout(older.timer);
  older.timer = null;
  saveOlder();
}
function saveOlderSoon() {
  if (!older.file || older.timer) return;
  older.timer = setTimeout(() => { older.timer = null; saveOlder(); }, OLDER_SAVE_MS);
  if (older.timer && typeof older.timer.unref === 'function') older.timer.unref();
}
function olderTitles(fd, file, end, st) {
  loadOlder();
  const key = String(file);
  const had = olderSeen.get(key);
  let out;
  if (had && had.ino === st.ino && had.dev === st.dev && had.end <= end) {
    /* Only what was added since the last read can hold a newer title. */
    const newer = had.end < end ? titlesBack(fd, end, Math.max(had.end, end - OLDER_SCAN_MAX)) : { custom: '', ai: '' };
    out = { ino: st.ino, dev: st.dev, end, custom: newer.custom || had.custom, ai: newer.ai || had.ai };
  } else {
    out = { ino: st.ino, dev: st.dev, end, ...titlesBack(fd, end, Math.max(0, end - OLDER_SCAN_MAX)) };
  }
  if (!olderSeen.has(key) && olderSeen.size >= (older.file ? OLDER_KEPT : 500)) olderSeen.delete(olderSeen.keys().next().value);
  const same = had && had.ino === out.ino && had.dev === out.dev && had.end === out.end && had.custom === out.custom && had.ai === out.ai;
  olderSeen.set(key, out);
  if (!same) saveOlderSoon();
  return out;
}

/* The rename Claude Code keeps in the folder beside transcript `file`, <id>/custom-title.json, { customTitle }, as its
   own list reads it when the transcript's tail holds no rename; '' when there is none. */
function sidecarTitleOf(file) {
  const id = path.basename(String(file || ''), '.jsonl');
  if (!SESSION_ID.test(id)) return '';
  let r = null;
  try { r = JSON.parse(fs.readFileSync(path.join(path.dirname(String(file)), id, 'custom-title.json'), 'utf8')); } catch (_) { return ''; }
  return r && typeof r.customTitle === 'string' ? r.customTitle.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
}

/*
 * The list's record of what it read of each transcript (list-store.js), kept in the engine's folder for the machine
 * (setListFolder): summarize() and kindOf() take a transcript's entry from it while the transcript has the size and
 * modification time the entry was read at, and keep there what they read otherwise, so that an engine started again
 * reads only the transcripts that changed meanwhile. The files beside a transcript that name it (sidecarTitleOf,
 * userTitleOf) are not kept there: they are read again each time a summary is made of an entry. Without a folder
 * nothing is kept, as in the checks; flushList() writes what is not written yet.
 */
let listed = null;
function setListFolder(dir) {
  const d = String(dir || '');
  if ((listed ? listed.dir : '') === d) return;
  if (listed) listed.store.dispose();
  listed = d ? { dir: d, store: createListStore({ dir: d }) } : null;
}
function flushList() { if (listed) listed.store.flush(); }
/* The entry kept for transcript `file` at the size and modification time of `st`, or undefined. */
const keptOf = (file, st) => (listed && st && typeof st === 'object' && Number.isFinite(st.size) ? listed.store.get(String(file), st.size, st.mtimeMs) : undefined);
const keepKind = (file, st, kind) => { if (listed && st) listed.store.put(String(file), st.size, st.mtimeMs, { k: kind }); };

/*
 * What summarize() reads of a transcript's records (readFacts), as the list's record keeps it: FACTS are its fields,
 * with their values for a transcript that gives none. `first` is its first prompt, `custom` and `ai` the last rename
 * and the last title Claude Code gave it in its tail; `olderFrom` the byte the tail began at, 0 when the tail is the
 * whole transcript; `olderRead` whether the titles before the tail were read (olderTitles), which they are only when
 * nothing nearer renames the conversation, and `olderCustom` and `olderAi` what they gave. A change to these fields
 * raises list-store.js FORMAT.
 */
const FACTS = Object.freeze({ createdAt: 0, lastActiveAt: 0, lastUserAt: 0, lastReplyAt: 0, saidAt: 0, cwd: '', startCwd: '', branch: '', first: '', custom: '',
  ai: '', olderFrom: 0, olderRead: false, olderCustom: '', olderAi: '' });
/* The facts `f` as the list's record keeps them, the fields with FACTS' values left out: null for a transcript with no
   messages, undefined for facts with a text longer than TEXT_MAX, which are not kept. */
function packFacts(f) {
  if (!f) return null;
  const out = {};
  for (const k of Object.keys(FACTS)) {
    const v = f[k];
    if (typeof v === 'string' && v.length > TEXT_MAX) return undefined;
    if (v !== FACTS[k]) out[k] = v;
  }
  return out;
}
/* The facts of `s` as the list's record keeps them (packFacts): null for a transcript with no messages, undefined for
   anything else than facts. */
function factsOf(s) {
  if (s === null) return null;
  if (!s || typeof s !== 'object' || Array.isArray(s)) return undefined;
  const out = { ...FACTS };
  for (const k of Object.keys(s)) {
    if (!Object.prototype.hasOwnProperty.call(FACTS, k) || typeof s[k] !== typeof FACTS[k]) return undefined;
    out[k] = s[k];
  }
  return out;
}
const keepFacts = (file, st, f) => { const s = packFacts(f); if (listed && s !== undefined) listed.store.put(String(file), st.size, st.mtimeMs, { s }); };

/* Reads the head and the tail of transcript `file`, open as `fd` with fstat `st`, for its facts (FACTS), and the
   session's kind from the head (kindOf); null when it has no messages. */
function readFacts(fd, file, st) {
  const size = st.size;
  const read = (at, len) => { const b = Buffer.alloc(len); const n = fs.readSync(fd, b, 0, len, at); return b.toString('utf8', 0, n); };
  const out = { ...FACTS };
  let messages = false, headTyped = 0;
  const headLen = Math.min(size, HEAD_BYTES);
  const head = read(0, headLen).split('\n');
  if (headLen < size) head.pop();
  /* The session's kind (kindOf), from the head read here. */
  if (!kinds.has(file)) {
    const whole = headLen < size || head[head.length - 1] === '' ? head : head.slice(0, -1);
    const kind = kindOfLines(whole);
    if (kind !== undefined && kind !== null) { kinds.set(file, kind); keepKind(file, st, kind); }
  }
  for (const l of head) {
    const r = l && l[0] === '{' ? parse(l) : null;
    if (!r) continue;
    if (!out.createdAt && timeOf(r)) out.createdAt = timeOf(r);
    if (!out.cwd && typeof r.cwd === 'string') out.cwd = out.startCwd = r.cwd;
    if (isMessage(r)) messages = true;
    if (isTyped(r) && !out.first) out.first = promptOf(r);
    if (isUsers(r)) headTyped = timeOf(r) || headTyped;
  }
  const tailOf = (len) => { const lines = read(size - len, len).split('\n'); if (len < size) lines.shift(); return lines; };
  const scan = (lines) => {
    for (let i = lines.length - 1; i >= 0; i--) {
      const l = lines[i];
      if (!l || l[0] !== '{') continue;
      if (!out.custom && l.includes('"type":"custom-title"')) { const r = parse(l); if (r && typeof r.customTitle === 'string') out.custom = r.customTitle.trim(); continue; }
      if (!out.ai && l.includes('"type":"ai-title"')) { const r = parse(l); if (r && typeof r.aiTitle === 'string') out.ai = r.aiTitle.trim(); continue; }
      const isUser = l.includes('"type":"user"'), isReply = l.includes('"type":"assistant"');
      if ((isUser || isReply) && (!out.lastActiveAt || (isUser && !out.lastUserAt) || (isReply && !out.saidAt))) {
        const r = parse(l);
        if (!isMessage(r)) continue;
        messages = true;
        if (!out.lastActiveAt) { out.lastActiveAt = timeOf(r); if (typeof r.cwd === 'string' && r.cwd) out.cwd = r.cwd; out.branch = branchOf(r); }
        if (r.type === 'assistant' && !out.saidAt && !asksForTools(r)) out.saidAt = timeOf(r);
        if (!out.lastUserAt && isUsers(r)) out.lastUserAt = timeOf(r);
      }
    }
  };
  let tailLen = Math.min(size, TAIL_BYTES);
  let tail = tailOf(tailLen);
  scan(tail);
  /* A tail that holds no whole message, as when the last one carries a large image, is read again at
     LONG_TAIL_BYTES. */
  if (!out.lastActiveAt && tailLen < Math.min(size, LONG_TAIL_BYTES)) {
    tailLen = Math.min(size, LONG_TAIL_BYTES);
    tail = tailOf(tailLen);
    scan(tail);
  }
  if (!messages) return null;
  /* The last reply the page shows: a turn that ended quietly is passed over, and a tail of such turns only, which has
     replies all the same, is read again further back. */
  out.lastReplyAt = lastShownReplyAt(tail);
  if (!out.lastReplyAt && out.saidAt && tailLen < Math.min(size, LONG_TAIL_BYTES)) {
    const len = Math.min(size, LONG_TAIL_BYTES);
    const more = read(size - len, len).split('\n');
    if (len < size) more.shift();
    out.lastReplyAt = lastShownReplyAt(more);
  }
  if (tailLen < size) out.olderFrom = size - tailLen;
  /* A transcript's records of model requests can be long enough that its tail holds no typed message; the head's
     last one is then the latest known. */
  if (!out.lastUserAt) out.lastUserAt = headTyped;
  if (!out.lastActiveAt) out.lastActiveAt = out.createdAt;
  return out;
}

/* The titles before the tail of transcript `file` (olderTitles), read through `fd`, or by opening the file when there
   is none; null when it cannot be read. */
function olderOf(file, from, fd) {
  if (fd !== undefined && fd !== null) return olderTitles(fd, file, from, fs.fstatSync(fd));
  let own;
  try {
    own = openRegular(file);
    return olderTitles(own, file, from, fs.fstatSync(own));
  } catch (_) {
    return null;
  } finally {
    if (own !== undefined) try { fs.closeSync(own); } catch (_) { /* closed */ }
  }
}

/* The summary of transcript `file` from its facts `f` (readFacts), at the size and time of `st`; `fd` reads the titles
   before its tail when they are needed and were not read. */
function summaryOf(file, f, st, fd) {
  const out = { id: path.basename(file, '.jsonl'), title: '', createdAt: f.createdAt, lastActiveAt: f.lastActiveAt, lastUserAt: f.lastUserAt,
    lastReplyAt: f.lastReplyAt, saidAt: f.saidAt, cwd: f.cwd, startCwd: f.startCwd, branch: f.branch };
  let custom = f.custom, ai = f.ai;
  /* No rename in the tail: the conversation is named by the rename record Claude Code keeps beside the transcript
     (sidecarTitleOf), else by a rename before the tail. */
  if (!custom) custom = sidecarTitleOf(file);
  if (!custom && f.olderFrom > 0) {
    if (!f.olderRead) {
      const older = olderOf(file, f.olderFrom, fd);
      if (older) Object.assign(f, { olderRead: true, olderCustom: older.custom, olderAi: older.ai });
    }
    custom = f.olderCustom;
    if (!ai) ai = f.olderAi;
  }
  /* Nor before it, as far as that reads: a title the user gave in Agent Tower still names it (userTitleOf). */
  if (!custom) custom = userTitleOf(file);
  out.title = custom || ai || f.first;
  out.titleFrom = custom ? 'custom' : ai ? 'ai' : f.first ? 'prompt' : '';
  out.prompt = out.titleFrom === 'prompt' ? '' : f.first;
  out.background = isBackground(file, st);
  out.kind = listKindOf(file, st);
  return out;
}

/* Reads a transcript's head and tail for its { id, title, titleFrom, prompt, createdAt, lastActiveAt, lastUserAt,
   lastReplyAt, saidAt, cwd, startCwd, branch, background, kind }: `titleFrom` says where the title is from, 'custom' (a
   rename), 'ai' (the title Claude Code gave it) or 'prompt' (its first prompt), and `prompt` holds it when
   the title is another, '' otherwise; `cwd` the folder its last message was written
   in and `startCwd` its first one; `branch` the Git branch its last message was written on (branchOf), '' when none;
   `background` saying that no person started the session (kindOf) and `kind` its list row's (listKindOf); null when
   it has no messages, or is not a regular file. With `at`, the { size, mtimeMs } a listing found the transcript at,
   what the list's record keeps for it at those (setListFolder) is taken without opening it; without, what it keeps
   for the transcript as it is when opened. */
function summarize(file, at) {
  const kept = (st, fd) => {
    const e = keptOf(file, st);
    const f = e ? factsOf(e.s) : undefined;
    if (!f) return f;
    const read = f.olderRead;
    const out = summaryOf(file, f, st, fd);
    if (f.olderRead !== read) keepFacts(file, st, f);
    return out;
  };
  if (at && typeof at === 'object') { const s = kept(at, null); if (s !== undefined) return s; }
  let fd;
  try {
    fd = openRegular(file);
    const st = fs.fstatSync(fd);
    if (!at || at.size !== st.size || at.mtimeMs !== st.mtimeMs) { const s = kept(st, fd); if (s !== undefined) return s; }
    const f = readFacts(fd, file, st);
    const out = f ? summaryOf(file, f, st, fd) : null;
    keepFacts(file, st, f);
    return out;
  } catch (_) {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}
/* Whether summarize(t.file, t) takes the summary of transcript `t`, { file, size, mtimeMs }, from the list's record. */
const summaryKept = (t) => { const e = t ? keptOf(t.file, t) : undefined; return !!e && factsOf(e.s) !== undefined; };

/* Whether version `v`, such as "2.1.277", is at least `from`. */
function atLeast(v, from) {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v || ''));
  if (!m) return false;
  for (let i = 0; i < 3; i++) {
    const n = Number(m[i + 1]);
    if (n !== from[i]) return n > from[i];
  }
  return true;
}

/* A prompt: a user record with text of its own, not a tool's result, a model-only record or the summary that carries a
   conversation on after compaction. */
function isPrompt(r) {
  if (!r || r.type !== 'user' || r.isMeta || r.isCompactSummary || r.isVisibleInTranscriptOnly) return false;
  const c = contentOf(r);
  if (typeof c === 'string') return !!c.trim();
  return Array.isArray(c) && c.some((b) => b && b.type === 'text') && !c.some((b) => b && b.type === 'tool_result');
}

function promptKind(r) {
  if (r.origin && r.origin.kind === 'human') return '';
  if (r.turnOrigin === 'sdk') return 'sdk';
  if (r.origin || r.turnOrigin) return '';
  return atLeast(r.version, HUMAN_ORIGIN_FROM) ? 'sdk' : '';
}

/* The kind the whole records `lines` give, or undefined when they hold no record linked to a parent, or no prompt after
   it. A change to how a kind is read here raises list-store.js KINDS, or a new build would take the kinds an earlier
   one read. */
function kindOfLines(lines) {
  const at = lines.findIndex((l) => l.includes('"parentUuid":'));
  if (at < 0) return undefined;
  const first = parse(lines[at]);
  if (!first || typeof first !== 'object') return null;
  if (SDK.test(String(first.entrypoint || ''))) return 'sdk';
  if (typeof first.sessionKind === 'string' && first.sessionKind) return first.sessionKind;
  for (let i = at; i < lines.length; i++) {
    const r = lines[i] && lines[i][0] === '{' ? parse(lines[i]) : null;
    if (isPrompt(r)) return promptKind(r);
  }
  return undefined;
}

function readKind(file, now) {
  let fd;
  try {
    fd = openRegular(file);
    const st = fs.fstatSync(fd);
    const { kind, lasting } = kindIn(fd, st, now);
    if (lasting) keepKind(file, st, kind);
    return kind;
  } catch (_) {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}
/* readKind() of transcript `fd`, of fstat `st`: { kind, lasting }, `lasting` false when the kind may be another
   without the transcript changing, as a null one of a transcript that has a linked record and has not settled yet. A
   transcript with no linked record at all has none (null) until records are added. */
function kindIn(fd, st, now) {
  for (const most of [HEAD_BYTES, KIND_BYTES]) {
    const size = Math.min(st.size, most);
    const b = Buffer.alloc(size);
    const n = fs.readSync(fd, b, 0, size, 0);
    /* The last piece has no line end: it is the end of a part read, or a record still being written. */
    const lines = b.toString('utf8', 0, n).split('\n').slice(0, -1);
    const kind = kindOfLines(lines);
    if (kind !== undefined) return { kind, lasting: kind !== null };
    if (n >= st.size) {
      if (!lines.some((l) => l.includes('"parentUuid":'))) return { kind: null, lasting: true };
      return now - st.mtimeMs >= SETTLED_MS ? { kind: '', lasting: true } : { kind: null, lasting: false };
    }
  }
  return { kind: '', lasting: true };
}

/*
 * What started the session of a transcript, read as Claude Code reads it for its own list. The first record linked to a
 * parent carries the entry point: an SDK one (sdk-cli for `claude -p`) is 'sdk'; it also carries the sessionKind of a
 * `claude --bg` session ('bg') or a daemon session ('daemon', 'daemon-worker'). Otherwise the first prompt decides: a
 * prompt typed in a terminal or a panel carries origin.kind "human" and one given to `claude -p` carries turnOrigin
 * "sdk", and since a version marks every typed prompt (HUMAN_ORIGIN_FROM), a prompt with neither mark from such a version
 * is 'sdk' too. A `claude -p` that a conversation runs from its Bash tool inherits that conversation's entry point, so
 * only its prompt tells it apart. '' for a session a person started; null while that cannot be read yet: no linked
 * record, or no prompt in a transcript that changed in the last SETTLED_MS. A session's kind does not change, so it is
 * read once, and kept in the list's record (setListFolder): with `at`, the { size, mtimeMs } a listing found the
 * transcript at, the kind kept for it at those is taken without reading it, as is the null of a transcript that has
 * no linked record at all, which is kept there only (kindIn).
 */
const kinds = new Map();
function kindOf(file, { now = Date.now(), at } = {}) {
  if (kinds.has(file)) return kinds.get(file);
  const e = keptOf(file, at);
  if (e && e.k === null) return null;
  if (e && typeof e.k === 'string') { kinds.set(file, e.k); return e.k; }
  const kind = readKind(file, now);
  if (kind !== null) kinds.set(file, kind);
  return kind;
}

const isBackground = (file, at) => BACKGROUND.has(kindOf(file, { at }));

/* The kind of a session list row for transcript `file` (contract.js): 'background' for a `claude -p` run or a
   `claude --bg` session, '' for a daemon session, which no list shows, else 'user', also while kindOf cannot tell yet.
   `at` as kindOf's. */
const DAEMON = new Set(['daemon', 'daemon-worker']);
function listKindOf(file, at) {
  const k = kindOf(file, { at });
  if (DAEMON.has(k)) return '';
  return k === 'bg' || k === 'sdk' ? 'background' : 'user';
}

/* The conversations started in `cwd`, most recently active first, without the background sessions. */
function list(cwd, opts = {}) {
  const out = [];
  for (const dir of projectFolders(cwd, opts)) {
    let names;
    try { names = fs.readdirSync(dir); } catch (_) { continue; }
    for (const n of names) {
      if (!n.endsWith('.jsonl') || !SESSION_ID.test(n.slice(0, -6))) continue;
      const s = summarize(path.join(dir, n));
      if (s && !s.background) out.push(s);
    }
  }
  return out.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
}

/*
 * The transcripts of every project folder, most recently written first, at most `limit`: [{ id, file, mtimeMs, size }],
 * of a conversation with copies in several only the live one (liveCopy).
 * Background sessions (kindOf) are left out, but for those `keep(id)` says to list all the same. Beyond the folders'
 * listings and the files' stats, only the head of a transcript not read before is read, for its kind. `skipped(file,
 * why)` hears once of each file left out because it cannot be read.
 */
function recentTranscripts({ env = process.env, limit = 200, keep = () => false, skipped } = {}) {
  const root = projectsDir(env);
  const r = rootFolders(root);
  if (!r) return [];
  const out = [];
  for (const name of r.dirs) {
    const dir = path.join(root, name);
    let names;
    try { names = fs.readdirSync(dir); } catch (_) { continue; }
    for (const n of names) { const t = transcriptEntry(dir, n, skipped); if (t) out.push(t); }
  }
  return recentOf(out, { limit, keep });
}
/* recentTranscripts() of the transcripts `out`, [{ id, file, mtimeMs, size }] of every project folder, as read
   elsewhere (transcript-index.js). */
function recentOf(out, { limit = 200, keep = () => false } = {}) {
  const shown = [];
  for (const t of listedOf(out)) {
    if (shown.length >= limit) break;
    if (keep(t.id) || !isBackground(t.file, t)) shown.push(t);
  }
  return shown;
}
/* recentOf() letting the event loop turn every `sliceMs`: telling the kind of a transcript not read before reads its
   head, and a listing after a new build reads hundreds of them. */
async function recentOfPaced(out, { limit = 200, keep = () => false, sliceMs = 15 } = {}) {
  const shown = [];
  let slice = Date.now();
  for (const t of listedOf(out)) {
    if (shown.length >= limit) break;
    if (Date.now() - slice >= sliceMs) { await new Promise((resolve) => setImmediate(resolve)); slice = Date.now(); }
    if (keep(t.id) || !isBackground(t.file, t)) shown.push(t);
  }
  return shown;
}
/* Transcripts `out`, of a conversation with copies in several project folders only the live one (liveCopy), most
   recently written first. */
function listedOf(out) {
  const byId = new Map();
  for (const t of out) { if (byId.has(t.id)) byId.get(t.id).push(t.file); else byId.set(t.id, [t.file]); }
  const live = new Map([...byId].filter(([, l]) => l.length > 1).map(([id, l]) => [id, liveCopy(l)]));
  const listed = live.size ? out.filter((t) => !live.has(t.id) || live.get(t.id) === t.file) : out;
  return listed.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

/* The replay of a transcript (history.js): the last `turns` turns, or those before `before`. */
const historyOf = (file, opts) => history.historyOf(file, opts);

/* The messages the user typed in a transcript, first to last: [{ messageId, text, at }]. */
const userMessagesOf = (file, opts) => history.userMessagesOf(file, opts);
const recordOf = (file, uuid) => history.recordOf(file, uuid);

/*
 * Renames a conversation no process has open, as Claude Code's own rename does: a custom-title record on a line of its
 * own at the end of the transcript.
 */
function appendTitle(file, sessionId, title) {
  let fd;
  try {
    fd = fs.openSync(file, 'r+');
    const size = fs.fstatSync(fd).size;
    let lead = '';
    if (size > 0) {
      const b = Buffer.alloc(1);
      fs.readSync(fd, b, 0, 1, size - 1);
      if (b[0] !== 0x0a) lead = '\n';
    }
    fs.writeSync(fd, lead + JSON.stringify({ type: 'custom-title', customTitle: title, sessionId }) + '\n', size);
    return true;
  } catch (_) {
    return false;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}

/* Files and bytes under `p`, links not followed: { files, bytes }, or null when there is nothing. */
function measure(p) {
  let st;
  try { st = fs.lstatSync(p); } catch (_) { return null; }
  if (!st.isDirectory()) return { files: 1, bytes: st.size };
  let files = 0, bytes = 0;
  let names = [];
  try { names = fs.readdirSync(p); } catch (_) { names = []; }
  for (const n of names) { const m = measure(path.join(p, n)); if (m) { files += m.files; bytes += m.bytes; } }
  return { files, bytes };
}

/*
 * What Claude Code keeps for conversation `id` besides its transcript, in its folder `config`: [{ path, kind, files,
 * bytes }], `kind` 'subagent' or 'tool output' (the folder beside each transcript of `file`, a path or a list of the
 * copies, when given), 'file checkpoint' (file-history/<id>/, behind rewind), 'session data' (session-env/<id>/,
 * todos/<id>-*.json, what else the folder beside a transcript holds, or that entry itself when it is not a folder, such
 * as a link) or 'debug log' (debug/<id>.txt).
 */
function sessionFilesOf(config, id, file = '') {
  if (!SESSION_ID.test(String(id || '')) || !config) return [];
  const out = [];
  const add = (p, kind) => { const m = measure(p); if (m) out.push({ path: p, kind, ...m }); };
  for (const f of (Array.isArray(file) ? file : [file]).filter((x) => typeof x === 'string' && x)) {
    const beside = f.replace(/\.jsonl$/, '');
    if (beside === f || path.basename(beside) !== id) continue;
    let st = null;
    try { st = fs.lstatSync(beside); } catch (_) { st = null; }
    if (st && !st.isDirectory()) { add(beside, 'session data'); continue; }
    let names = [];
    try { names = st ? fs.readdirSync(beside) : []; } catch (_) { names = []; }
    for (const n of names) add(path.join(beside, n), n === 'subagents' ? 'subagent' : n === 'tool-results' ? 'tool output' : 'session data');
  }
  add(path.join(config, 'file-history', id), 'file checkpoint');
  add(path.join(config, 'session-env', id), 'session data');
  add(path.join(config, 'debug', `${id}.txt`), 'debug log');
  let todos = [];
  try { todos = fs.readdirSync(path.join(config, 'todos')); } catch (_) { todos = []; }
  for (const n of todos) if (n.startsWith(`${id}-`) && n.endsWith('.json')) add(path.join(config, 'todos', n), 'session data');
  return out;
}

/*
 * The work plan plugin's files for conversations, in its data folder <config>/plugins/data/PLAN_DATA
 * (chat/src/claude-workplan, which uses these): the plan <id>.json, what the plugin's hooks and the extension keep
 * beside it, <id><suffix> (PLAN_SUFFIXES), the rows closed a day ago in closed/<id>.json, the last notes about its lead
 * supervisor in stewards-told/, and the plan's lock folder <id>.json.lock while a hook writes it. Here so that the
 * engine, which the conversation host runs without the chat pages' modules, deletes them with the conversation.
 */
const PLAN_DATA = 'agent-work-plan-agent-tower';
const PLAN_SUFFIXES = Object.freeze(['.json', '.turn', '.nudged', '.settled', '.offered', '.watermark', '.tz', '.images-told', '.compacted',
  '.briefed', '.injected', '.skills', '.skills-seen', '.skill-search-told', '.model.json', '.tasks', '.steward-seen', '.reply.json',
  '.steward.json', '.title.json', '.titling.json']);
const planDirOf = (config) => path.join(config, 'plugins', 'data', PLAN_DATA);
/*
 * The title the user gave conversation transcript `file` in Agent Tower, from the record of who set its title beside
 * its plan (<config>/plugins/data/PLAN_DATA/<id>.title.json, chat/src/host/title-record.js), '' when the user gave
 * none. A title Claude Code generates never replaces one the user gave, wherever in the transcript the rename is: a
 * rename further back than a transcript's title search reads (sessions' OLDER_SCAN_MAX, history's TITLE_SCAN_MAX),
 * or made before the transcript was copied, still names the conversation.
 */
function userTitleOf(file) {
  const id = path.basename(String(file || ''), '.jsonl');
  if (!SESSION_ID.test(id)) return '';
  const config = path.dirname(path.dirname(path.dirname(path.resolve(String(file)))));
  let r = null;
  try { r = JSON.parse(fs.readFileSync(path.join(planDirOf(config), `${id}.title.json`), 'utf8')); } catch (_) { return ''; }
  if (!r || typeof r !== 'object' || !Number.isInteger(r.format) || r.format < 1 || r.by !== 'user') return '';
  return typeof r.title === 'string' ? r.title.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
}
/* The plan files of conversation `id` in the plans folder `dir`: [{ path, bytes, plan }], `plan` true for the plan and
   the rows closed from it. Only names built from a session id are looked at. */
function planFilesOf(dir, id) {
  if (!SESSION_ID.test(String(id || '')) || !dir) return [];
  const names = [...PLAN_SUFFIXES.map((s) => `${id}${s}`), path.join('closed', `${id}.json`), path.join('stewards-told', `${id}.json`), path.join('stewards-told', `${id}.supervisor.json`)];
  const out = [];
  for (const name of names) {
    try {
      const st = fs.lstatSync(path.join(dir, name));
      if (st.isFile()) out.push({ path: path.join(dir, name), bytes: st.size, plan: name === `${id}.json` || name === path.join('closed', `${id}.json`) });
    } catch (_) { /* not there */ }
  }
  return out;
}
/* Deletes planFilesOf(dir, id), and the plan's lock folder when it is empty; returns the paths removed. */
function removePlanFiles(dir, id) {
  const removed = [];
  for (const f of planFilesOf(dir, id)) { try { fs.unlinkSync(f.path); removed.push(f.path); } catch (_) { /* gone meanwhile */ } }
  if (SESSION_ID.test(String(id || '')) && dir) { try { fs.rmdirSync(path.join(dir, `${id}.json.lock`)); removed.push(path.join(dir, `${id}.json.lock`)); } catch (_) { /* not there, or held */ } }
  return removed;
}

/* Deletes a conversation's transcript and the folder beside it that holds its subagents' and tools' files. */
function removeTranscript(file) {
  fs.rmSync(file, { force: true });
  if (listed) listed.store.drop(String(file));
  const dir = file.replace(/\.jsonl$/, '');
  if (dir !== file && SESSION_ID.test(path.basename(dir))) fs.rmSync(dir, { recursive: true, force: true });
}

/*
 * The live processes that have a conversation open, by session id: a Map of id to [{ pid, kind, entrypoint, status,
 * cwd, waitingFor?, startedAt?, statusUpdatedAt? }], in the order of their pids, read from the sessions folder. `kind`
 * is 'interactive', 'bg' or a daemon's, `status` 'busy' while a turn runs in it and 'waiting' while it waits for the
 * user, `waitingFor` then the record's phrase for what it waits for (turnOf), `statusUpdatedAt` when the record last
 * changed its status. `alive(pid)` says whether a process runs, and `start(pid)` gives its start
 * time (processes.js startOf), '' where it cannot be read; a live process whose start time is not its record's
 * procStart (processes.js sameStart) is a later one with the same pid, and where the two cannot be compared (Windows,
 * which gives no start time here, or a procStart in a form not read) the pid alone decides. `ownPids` are the processes
 * started here, which do not count. `ids`, when given, are the only conversations looked for.
 */
function openProcesses({ env = process.env, alive = isAlive, start = startOf, ownPids = [], ids = null, platform = process.platform, own = descendsFrom } = {}) {
  const dir = path.join(claudeDir(env), 'sessions');
  const out = new Map();
  let names;
  try { names = fs.readdirSync(dir); } catch (_) { return out; }
  const found = [];
  for (const n of names) {
    if (!/^\d+\.json$/.test(n)) continue;
    const rec = parse((() => { try { return fs.readFileSync(path.join(dir, n), 'utf8'); } catch (_) { return ''; } })());
    if (!rec || typeof rec.sessionId !== 'string' || !rec.sessionId || (ids && !ids.has(rec.sessionId))) continue;
    const pid = Number(rec.pid || n.slice(0, -5));
    /* A record another machine sharing this home folder wrote names a pid of that machine, which cannot be looked at
       here: it counts as open, on that machine. */
    const away = claudeRecordElsewhere(rec.pidDomain, { platform });
    /* The engine's own process, or the program a launcher it started runs (a wrapper script's claude), is not elsewhere. */
    if (!pid || (!away && (ownPids.includes(pid) || !alive(pid) || own(pid, ownPids)))) continue;
    const kept = rec.procStart;
    if (!away && kept !== undefined && kept !== null && kept !== '' && sameStart(start(pid), kept, platform) === false) continue;
    found.push({ sessionId: rec.sessionId, pid, kind: String(rec.kind || ''), entrypoint: String(rec.entrypoint || ''), status: String(rec.status || ''),
      cwd: typeof rec.cwd === 'string' ? rec.cwd : '', machine: away,
      ...(rec.status === 'waiting' && typeof rec.waitingFor === 'string' && rec.waitingFor.trim() ? { waitingFor: rec.waitingFor.replace(/\s+/g, ' ').trim().slice(0, 80) } : {}),
      ...(Number.isFinite(rec.startedAt) && rec.startedAt > 0 ? { startedAt: rec.startedAt } : {}), ...(typeof rec.jobId === 'string' && rec.jobId ? { jobId: rec.jobId } : {}),
      ...(Number.isFinite(rec.statusUpdatedAt) && rec.statusUpdatedAt > 0 ? { statusUpdatedAt: rec.statusUpdatedAt } : {}) });
  }
  for (const { sessionId, ...p } of found.sort((a, b) => a.pid - b.pid)) {
    if (!out.has(sessionId)) out.set(sessionId, []);
    out.get(sessionId).push(p);
  }
  return out;
}

/* What the session records of conversation `sessionId` on this machine say of processes `pids`, or of the claude
   process a launcher among them runs: 'idle' when each such record says so, else the status of one that does not
   ('busy', 'waiting', ...), '' when no record names one of them. The options are openProcesses()'s. */
function statusOfPids(sessionId, pids, opts = {}) {
  const want = (Array.isArray(pids) ? pids : []).filter((p) => Number.isInteger(p) && p > 0);
  if (!want.length) return '';
  const own = opts.own || descendsFrom;
  const found = (openProcesses({ ...opts, ids: new Set([String(sessionId)]) }).get(String(sessionId)) || [])
    .filter((p) => !p.machine && (want.includes(p.pid) || own(p.pid, want)));
  if (!found.length) return '';
  const busy = found.find((p) => p.status !== 'idle');
  return busy ? busy.status || 'busy' : 'idle';
}

/*
 * What the processes `procs` (openProcesses entries of one conversation) say of its turn, as a list row's status:
 * { status: 'waiting', waitingFor? } when one of them waits for the user, else { status: 'working' } when a turn runs
 * in one, else null. `waitingFor` is { kind } (src/wait-reason.js) for a phrase of WAIT_KINDS, the phrases the record
 * and `claude agents --json` give, grouped by kind; another phrase gives none. A record another
 * machine wrote is left out: whether its process still runs cannot be told here, and a record left behind would mark
 * the row for ever.
 */
const WAIT_KINDS = Object.freeze({ 'permission prompt': 'permission', 'sandbox request': 'permission', 'worker request': 'permission',
  'goal proposal': 'permission', 'input needed': 'question', 'dialog open': 'choice' });
function turnOf(procs) {
  const here = (Array.isArray(procs) ? procs : []).filter((p) => p && !p.machine);
  const waiting = here.find((p) => p.status === 'waiting');
  if (waiting) {
    const kind = Object.prototype.hasOwnProperty.call(WAIT_KINDS, waiting.waitingFor) ? WAIT_KINDS[waiting.waitingFor] : '';
    return { status: 'waiting', ...(kind ? { waitingFor: { kind } } : {}) };
  }
  return here.some((p) => p.status === 'busy') ? { status: 'working' } : null;
}

/*
 * Which process is the old one when several have a conversation open from different folders. Claude Code keeps a
 * transcript in the project folder of the folder its process runs in, so a conversation continued from another folder
 * has a copy in each, and a process started on the earlier folder resumes that folder's copy, which may be far behind.
 * The copies are compared as they stood when the latest of the processes started (its record's startedAt): when the
 * newest records of two of them are STALE_GAP_MS or more apart, the processes on the older copy are the old ones,
 * whichever started first. With a smaller gap, or the processes all in one project folder, none is.
 */
const STALE_GAP_MS = 10 * 60 * 1000;
const BACK_MAX = 16 * 1024 * 1024;
const BACK_CHUNK = 256 * 1024;

/* The time of the newest record of transcript `file` written before `before`: -Infinity when the file cannot be read or
   holds none, and `before` itself when its last BACK_MAX bytes hold only later ones. */
function newestBefore(file, before) {
  let fd;
  try { fd = openRegular(file); } catch (_) { return -Infinity; }
  try {
    const size = fs.fstatSync(fd).size;
    let end = size, carry = Buffer.alloc(0), later = false;
    while (end > 0 && size - end < BACK_MAX) {
      const start = Math.max(0, end - BACK_CHUNK);
      const b = Buffer.alloc(end - start);
      const n = fs.readSync(fd, b, 0, b.length, start);
      let text = Buffer.concat([b.subarray(0, n), carry]);
      end = start;
      if (start > 0) {
        /* The bytes before the first line end finish a line that began in the part before. */
        const cut = text.indexOf(10);
        if (cut < 0) { carry = text; continue; }
        carry = text.subarray(0, cut);
        text = text.subarray(cut + 1);
      }
      const lines = text.toString('utf8').split('\n');
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i] || lines[i][0] !== '{' || !lines[i].includes('"timestamp"')) continue;
        const t = timeOf(parse(lines[i]));
        if (!t) continue;
        if (t < before) return t;
        later = true;
      }
    }
    return later || size - end >= BACK_MAX ? before : -Infinity;
  } finally {
    try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}

/*
 * The copies the processes `procs` ([{ key, cwd, startedAt }]) of conversation `id` run: a Map of each key to { cwd,
 * newest, stale, behindMs }, `cwd` the folder whose copy it is, `newest` its newest record before the latest start,
 * `stale` true for the processes on the older copy and `behindMs` how far that copy was behind; empty when the
 * processes run in one project folder or a start time is missing.
 */
function copiesOf(id, procs, { env = process.env, platform = process.platform } = {}) {
  const out = new Map();
  const nameOf = (cwd) => fold(projectName(cwd), platform);
  const list = (Array.isArray(procs) ? procs : []).filter((p) => p && typeof p.cwd === 'string' && p.cwd);
  const names = new Set(list.map((p) => nameOf(p.cwd)));
  if (list.length < 2 || names.size < 2 || list.some((p) => !(Number(p.startedAt) > 0))) return out;
  const before = Math.max(...list.map((p) => Number(p.startedAt)));
  const copies = new Map();
  for (const name of names) {
    const cwd = list.find((p) => nameOf(p.cwd) === name).cwd;
    const file = projectFolders(cwd, { env, platform }).map((d) => path.join(d, `${id}.jsonl`)).find((f) => fs.existsSync(f)) || '';
    copies.set(name, { cwd, newest: file ? newestBefore(file, before) : -Infinity });
  }
  const times = [...copies.values()].map((c) => c.newest).sort((a, b) => a - b);
  const gap = times[1] - times[0];
  for (const p of list) {
    const c = copies.get(nameOf(p.cwd));
    const stale = gap >= STALE_GAP_MS && c.newest === times[0];
    out.set(p.key, { cwd: c.cwd, newest: c.newest, stale, behindMs: stale ? gap : 0 });
  }
  return out;
}

const utc = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const minutes = (ms) => (Number.isFinite(ms) ? `${Math.round(ms / 60000)} minutes` : 'an unknown time');
/*
 * The lines the session list's hover adds to each place of `places` (openProcesses entries, [{ pid, cwd, startedAt }])
 * where conversation `id` is open, by pid, when the processes run copies in different folders (copiesOf). `here`, when
 * a process of this window has the conversation open, is that process: { pids, cwd }, its record found among the
 * sessions folder's by its pids (the process started here and those it started); the old one among the others is said
 * of each of them. The Map's `copy` is another Map, of each pid of `places` and 'here' to 'stale' for a process on the
 * old copy and 'current' for one on another, for the supervisors' rows (processRow); it is empty when there are no
 * copies.
 */
function copyNotes(id, places, here = null, { env = process.env, platform = process.platform, own = descendsFrom } = {}) {
  const out = new Map();
  const others = (Array.isArray(places) ? places : []).filter((p) => p && !p.machine && Number.isInteger(p.pid));
  let self = null;
  if (here && Array.isArray(here.pids) && here.pids.length) {
    const dir = path.join(claudeDir(env), 'sessions');
    let names = [];
    try { names = fs.readdirSync(dir); } catch (_) { names = []; }
    for (const n of names) {
      if (!/^\d+\.json$/.test(n)) continue;
      const pid = Number(n.slice(0, -5));
      if (!here.pids.includes(pid) && !own(pid, here.pids)) continue;
      const rec = parse((() => { try { return fs.readFileSync(path.join(dir, n), 'utf8'); } catch (_) { return ''; } })());
      /* Another machine's process with one of these pids may have written over the record of this window's. */
      if (rec && rec.sessionId === id && !claudeRecordElsewhere(rec.pidDomain, { platform }) && Number(rec.startedAt) > 0) { self = { key: 'here', cwd: typeof rec.cwd === 'string' && rec.cwd ? rec.cwd : here.cwd, startedAt: Number(rec.startedAt) }; break; }
    }
  }
  const copies = copiesOf(id, [...others.map((p) => ({ key: p.pid, cwd: p.cwd, startedAt: p.startedAt })), ...(self ? [self] : [])], { env, platform });
  out.copy = new Map([...copies].map(([k, c]) => [k, c.stale ? 'stale' : 'current']));
  if (!copies.size) return out;
  const mine = copies.get('here');
  for (const p of others) {
    const c = copies.get(p.pid);
    if (!c) continue;
    const seen = c.newest > -Infinity ? `newest entry from ${utc(c.newest)} when the later process started` : 'which could not be read';
    const lines = [c.stale ? `The old process: its copy, kept for ${c.cwd}, was ${minutes(c.behindMs)} behind` : `On the copy kept for ${c.cwd}, ${seen}`];
    if (mine && mine.stale) lines.push(`This window runs the old copy, kept for ${mine.cwd}, ${minutes(mine.behindMs)} behind`);
    out.set(p.pid, lines);
  }
  return out;
}

/* The process that has `sessionId` open now, { pid, kind, entrypoint }, or null; the options as openProcesses()'s. */
function openElsewhere(sessionId, opts = {}) {
  const p = (openProcesses({ ...opts, ids: new Set([sessionId]) }).get(sessionId) || [])[0];
  return p ? { pid: p.pid, kind: p.kind, entrypoint: p.entrypoint, ...(p.machine ? { machine: true } : {}) } : null;
}

/* The terminal a process reads from, such as "pts/3" (Linux), or ''. */
function ttyOf(pid, { platform = process.platform, proc = '/proc' } = {}) {
  if (platform !== 'linux') return '';
  try {
    const m = /^\/dev\/((?:pts\/|tty)\w+)$/.exec(fs.readlinkSync(path.join(proc, String(pid), 'fd', '0')));
    return m ? m[1] : '';
  } catch (_) { return ''; }
}

/* "40s", "2h 5m", "3d 4h": how long a process has run, as the session list says it again from the place's startedAt
   (src/process-lines.js detailNow). */
const { lasted } = require('../../process-lines');

/* The variables of a process's environment that say which terminal it runs in, or {} where they cannot be read: from
   /proc on Linux (this user's processes only: `uid`, `ownerOf` and `skip` are src/proc-scan.js readable()'s), from ps
   on macOS. */
const TERMINAL_VARS = ['TERM_PROGRAM', 'TMUX', 'TMUX_PANE', 'STY'];
function terminalEnvOf(pid, { platform = process.platform, proc = '/proc', exec = run, uid, ownerOf, skip } = {}) {
  const out = {};
  try {
    if (platform === 'linux') {
      if (!require('../../proc-scan').readable(proc, pid, { uid, ownerOf, skip })) return out;
      for (const kv of fs.readFileSync(path.join(proc, String(pid), 'environ'), 'latin1').split('\0')) {
        const i = kv.indexOf('=');
        if (i > 0 && TERMINAL_VARS.includes(kv.slice(0, i))) out[kv.slice(0, i)] = kv.slice(i + 1);
      }
    } else if (platform === 'darwin') {
      for (const m of String(exec('ps', ['-wwE', '-o', 'command=', '-p', String(pid)])).matchAll(/(?:^|\s)(TERM_PROGRAM|TMUX|TMUX_PANE|STY)=(\S+)/g)) out[m[1]] = m[2];
    }
  } catch (_) { /* gone, or another user's */ }
  return out;
}
function run(cmd, args) {
  try { return require('child_process').execFileSync(cmd, args, { encoding: 'utf8', timeout: 3000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (_) { return ''; }
}
/* The name tmux gives the session of `pane`, asked through the server socket TMUX names; '' when it does not answer. */
function tmuxSessionOf(tmux, pane, { exec = run } = {}) {
  const socket = String(tmux || '').split(',')[0];
  if (!socket || !pane) return '';
  return String(exec('tmux', ['-S', socket, 'display-message', '-p', '-t', pane, '#S'])).trim().slice(0, 60);
}
/*
 * On Windows no environment of another process can be read, and a terminal is told by the programs above the process
 * instead, by name (windowsTerminalOf). One PowerShell run (winprocs.js runPowerShell) lists every process with its
 * parent, its creation time and its program's name; a process keeps its parent's id after the parent exits and Windows
 * may give that id to a later process, so a parent created after its child is none. The table is kept for WIN_TABLE_MS,
 * and no run starts within WIN_TABLE_MS of one that failed. ancestorsOf(pid) answers at once: the names from the
 * process up from a fresh table, else null, having started a run without waiting for it; onTable(fn) hears when a run
 * brought a table, so that a list that said only "a terminal" is read again. parentOf(pid) also answers at once. It
 * gives the parent's pid from a fresh table that has the process (0 for none), undefined while a run that may bring the
 * process into the table is under way, and 0 when no run starts. A process started since the table was read is not in
 * it.
 */
const WIN_TABLE_MS = 60000;
const MAX_ANCESTORS = 32;
const WIN_TABLE_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false',
  'try {',
  '  $l = @(Get-CimInstance -ClassName Win32_Process | ForEach-Object { [pscustomobject]@{ p = [int]$_.ProcessId; q = [int]$_.ParentProcessId; n = [string]$_.Name; s = [string]$(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() }) } })',
  '  ConvertTo-Json -Compress -Depth 4 -InputObject @{ ok = $true; list = $l }',
  '} catch {',
  '  ConvertTo-Json -Compress -InputObject @{ ok = $false; error = [string]$_ }',
  '}',
].join('\n');
/* WIN_TABLE_SCRIPT's answer: a Map of pid to { parent, started, name }, `started` a Windows file time (0n for none),
   or null when the run did not answer. */
function parseWindowsTable(stdout) {
  const lines = String(stdout || '').replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('{'));
  let d;
  try { d = JSON.parse(lines[lines.length - 1]); } catch (_) { return null; }
  if (!d || d.ok !== true) return null;
  const list = Array.isArray(d.list) ? d.list : d.list && typeof d.list === 'object' ? [d.list] : [];
  const out = new Map();
  for (const e of list) {
    if (!e || !Number.isInteger(e.p) || e.p <= 0) continue;
    out.set(e.p, { parent: Number.isInteger(e.q) ? e.q : 0, started: /^\d{1,20}$/.test(String(e.s || '')) ? BigInt(e.s) : 0n, name: typeof e.n === 'string' ? e.n : '' });
  }
  return out;
}
/* The parent of `pid` in `table`, 0 for none or for a later process given the parent's id. */
function windowsParent(table, pid) {
  const e = table.get(pid);
  if (!e || !e.parent || e.parent === pid) return 0;
  const p = table.get(e.parent);
  return p && p.started && e.started && p.started > e.started ? 0 : e.parent;
}
function createWindowsAncestry({ run = (script) => require('./winprocs').runPowerShell(script), now = Date.now, tableMs = WIN_TABLE_MS } = {}) {
  let table = null, at = -Infinity, failedAt = -Infinity, running = false;
  const listeners = new Set();
  const read = () => {
    if (running || now() - failedAt < tableMs) return;
    running = true;
    Promise.resolve().then(() => run(WIN_TABLE_SCRIPT)).then(parseWindowsTable, () => null).then((t) => {
      running = false;
      if (!t) { failedAt = now(); return; }
      table = t;
      at = now();
      for (const fn of [...listeners]) { try { fn(); } catch (_) { /* the listener's own */ } }
    });
  };
  return {
    ancestorsOf(pid) {
      if (!table || now() - at >= tableMs) { read(); return null; }
      const out = [];
      for (let q = pid, n = 0; q && n < MAX_ANCESTORS && table.has(q); n++) { out.push(table.get(q).name); q = windowsParent(table, q); }
      return out;
    },
    /* Call parentOf() only when a move of the official tabs needs it (chat/src/host/official-tabs.js), never from code
       that runs on a timer: a pid the fresh table lacks, such as one that has exited, starts a run over the whole table
       on every call. */
    parentOf(pid) {
      if (table && now() - at < tableMs && table.has(pid)) return windowsParent(table, pid);
      read();
      return running ? undefined : 0;
    },
    onTable(fn) { listeners.add(fn); return { dispose() { listeners.delete(fn); } }; },
  };
}
let ancestry = null;
/* The one table of this extension host. */
const windowsAncestry = () => ancestry || (ancestry = createWindowsAncestry());
/* The terminal the program names `names` (a process's and its ancestors') are in: Windows Terminal, VS Code's, a
   console window, or '' when none of them says. */
function windowsTerminalOf(names) {
  const lower = (Array.isArray(names) ? names : []).map((n) => String(n).toLowerCase());
  if (lower.includes('windowsterminal.exe')) return 'Windows Terminal';
  if (lower.some((n) => n === 'code.exe' || n === 'code - insiders.exe')) return 'a VS Code terminal';
  if (lower.includes('conhost.exe') || lower.includes('openconsole.exe')) return 'a console window';
  return '';
}

/* What a terminal process's environment says, kept per process (pid and start) for TERMINAL_KEEP_MS: it does not change
   while the process runs, and asking tmux starts a process. On Windows, `windows` is the terminal its ancestors name
   (windowsTerminalOf), and nothing is kept while their names are not known yet. */
const TERMINAL_KEEP_MS = 10 * 60 * 1000;
const terminals = new Map();
function terminalOf(p, { env = terminalEnvOf, tmuxSession = tmuxSessionOf, now = Date.now, platform = process.platform,
  ancestors = (pid) => windowsAncestry().ancestorsOf(pid) } = {}) {
  const key = `${p.pid}:${p.startedAt || ''}`;
  const hit = terminals.get(key);
  if (hit && now() - hit.at < TERMINAL_KEEP_MS) return hit.info;
  const e = env(p.pid) || {};
  const info = { program: e.TERM_PROGRAM || '', pane: e.TMUX && e.TMUX_PANE ? e.TMUX_PANE : '',
    tmux: e.TMUX && e.TMUX_PANE ? tmuxSession(e.TMUX, e.TMUX_PANE) : '', screen: e.STY ? String(e.STY).replace(/^\d+\./, '') : '' };
  if (platform === 'win32') {
    let names = null;
    try { names = ancestors(p.pid); } catch (_) { names = null; }
    if (!Array.isArray(names)) return info;
    info.windows = windowsTerminalOf(names);
  }
  if (!hit && terminals.size >= 256) terminals.delete(terminals.keys().next().value);
  terminals.set(key, { at: now(), info });
  return info;
}
/* The name of `claude --bg` job `jobId`, from its record in the Claude Code folder `root`, or ''. */
function jobNameOf(root, jobId) {
  if (!root || !/^[0-9a-z]{4,32}$/i.test(String(jobId || ''))) return '';
  try { const d = JSON.parse(fs.readFileSync(path.join(root, 'jobs', jobId, 'state.json'), 'utf8')); return d && typeof d.name === 'string' ? d.name.replace(/\s+/g, ' ').trim().slice(0, 60) : ''; } catch (_) { return ''; }
}

/* The words for a process the Agent Tower background process (the conversation host) runs with no window of it
   showing the conversation, for placeOf(). */
const TOWER_HOST_PLACE = 'the Agent Tower background process';
/* LABEL_MAX: docs/protocol.md, Limits. */
const OTHER_WINDOW = 'another VS Code window';
const LABEL_MAX = 80;
/*
 * Where a process of openProcesses() has the conversation open, as a session list row's `elsewhere` entry: { kind,
 * label, detail, running }, `label` a few words that read after "open in". A process the conversation host of this
 * extension runs while no window that uses it shows the conversation (`background(pid)`) is 'other', TOWER_HOST_PLACE,
 * since no window has it to bring forward. `kind` is 'vscode' for a process that another window of this extension
 * drives (`drivenElsewhere(pid)`), whose window the session list can bring forward;
 * Claude Code's own panel carries `official: 'claude'` and the process's `pid`: a panel process under one of `hostPids`
 * (the extension host of the window the list is for: its claude descends from it, `descends(pid, hostPids)`,
 * processes.js descendsFrom) is 'other', the panel of this window, with `thisWindow: true`, so that the window can
 * offer to move the conversation over; another one is 'vscode', the panel of another window, which the list asks to
 * bring the conversation forward, named "another VS Code window in <folder>" by the folder its process runs in. Then
 * 'desktop' for Claude Desktop, 'exec' for a `claude --bg` session (named by its job's name where `root`, the Claude Code
 * folder, has its record), a daemon, a `claude -p` run or another Agent SDK program, and 'terminal' for claude run in a
 * terminal: named by its tmux or screen session, as VS Code's terminal, else by its device where `tty(pid)` reads one,
 * else, on Windows, by the terminal its ancestors name (`terminal(p)` reads what its environment says, terminalOf).
 * `detail` holds the tmux pane, the terminal program, the device, the pid with how long the process has run (its
 * record's startedAt, against `now()`), and the folder; the entry also has that `startedAt`, so that the list says how
 * long it has run as of when its hover is drawn (src/process-lines.js detailNow). The folder is shortened under the home
 * folder, on Windows regardless of letter case, since a program VS Code starts there has a lower-case drive letter.
 */
function placeOf(p, { drivenElsewhere = () => false, background = () => false, tty = ttyOf, home = os.homedir(), terminal = terminalOf, root = '', now = Date.now,
  hostPids = [], descends = descendsFrom, platform = process.platform } = {}) {
  const e = String(p.entrypoint || ''), k = String(p.kind || '');
  const underHome = !!p.cwd && !!home && (platform === 'win32' ? inside(p.cwd, home, 'win32') : p.cwd === home || p.cwd.startsWith(`${home}/`));
  const folder = underHome ? `~${p.cwd.slice(home.length)}` : p.cwd;
  const ran = Number.isFinite(p.startedAt) && p.startedAt > 0 ? `, running for ${lasted(now() - p.startedAt)}` : '';
  const at = (kind, label, before = [], after = []) => ({ kind, label, detail: [...before, `pid ${p.pid}${ran}`, ...(folder ? [`in ${folder}`] : []), ...after],
    running: p.status === 'busy', ...(ran ? { startedAt: p.startedAt } : {}) });
  if (p.machine) return at('other', 'another machine sharing this home folder');
  if (background(p.pid)) return at('other', TOWER_HOST_PLACE);
  if (drivenElsewhere(p.pid)) return at('vscode', 'another VS Code window');
  if (e === 'claude-vscode') {
    const pids = Array.isArray(hostPids) ? hostPids.filter((x) => Number.isInteger(x) && x > 1) : [];
    if (pids.length && descends(p.pid, pids)) return { ...at('other', 'Claude Code\'s panel in this window'), pid: p.pid, official: 'claude', thisWindow: true };
    /* As for Codex's panel in another window (src/engines/codex/holders.js placeOf). */
    const named = folder && `${OTHER_WINDOW} in ${folder}`.length <= LABEL_MAX ? `${OTHER_WINDOW} in ${folder}` : OTHER_WINDOW;
    const place = at('vscode', named);
    if (named !== OTHER_WINDOW) place.detail = place.detail.filter((d) => d !== `in ${folder}`);
    return { ...place, pid: p.pid, official: 'claude' };
  }
  if (e.startsWith('claude-desktop') || e === 'local-agent') return at('desktop', 'Claude Desktop');
  if (k === 'bg') { const name = jobNameOf(root, p.jobId); return at('exec', name ? `claude --bg job "${name}"` : 'a claude --bg session', [], p.jobId ? [`Job ${p.jobId}`] : []); }
  if (k === 'daemon' || k === 'daemon-worker') return at('exec', 'a Claude Code daemon');
  if (e === 'sdk-cli') return at('exec', 'a claude -p run');
  if (SDK.test(e)) return at('exec', 'an Agent SDK program');
  if (e === 'cli') {
    const t = tty(p.pid);
    const i = terminal(p) || {};
    const label = i.program === 'vscode' ? 'a VS Code terminal' : i.tmux ? `tmux session "${i.tmux}"` : i.screen ? `screen session "${i.screen}"` : t ? `terminal ${t}`
      : i.windows || 'a terminal';
    const shown = folder && label !== 'a terminal' && !label.startsWith('terminal ') && `${label} in ${folder}`.length <= 80 ? `${label} in ${folder}` : label;
    return at('terminal', shown, [...(i.pane ? [`tmux pane ${i.pane}`] : []), ...(i.program && !['vscode', 'tmux'].includes(i.program) ? [`Terminal program: ${i.program}`] : []),
      ...(t && (i.tmux || i.screen || i.program === 'vscode') ? [`Device: /dev/${t}`] : [])]);
  }
  return at('other', 'another Claude Code process');
}

/* The place of the process this engine runs a conversation in, for processRow(). */
const HERE = Object.freeze({ kind: 'here', label: 'Agent Tower' });
/*
 * A session list row's `procs` entry, for the supervisors: process `p` ({ pid, startedAt }, an openProcesses() entry or
 * the engine's own process) at place `e` (placeOf(), or HERE): { pid, startedAt, kind, label, host?, idle? }.
 * `startedAt` is when the process started, 0 where that is not known; `host` names the extension host that drives the
 * engine's own process or a process another window of this extension drives, as `hostOf(pid)` gives it, so that the
 * window can be found from it; `idle` is there, true, when `idle` says the process is idle (index.js idleProcess);
 * `copy` is there, 'stale' or 'current', when the processes of the conversation run copies of its transcript in
 * different folders and `copy` says which this one runs (copyNotes).
 */
function processRow(p, e, { hostOf = () => 0, idle = false, copy = '' } = {}) {
  const at = Number(p && p.startedAt);
  const row = { pid: p.pid, startedAt: Number.isFinite(at) && at > 0 ? at : 0, kind: String((e && e.kind) || 'other'), label: String((e && e.label) || '') };
  if (row.kind === 'here' || row.kind === 'vscode') { const h = Number(hostOf(p.pid)) || 0; if (h > 0) row.host = h; }
  if (idle === true) row.idle = true;
  if (copy === 'stale' || copy === 'current') row.copy = copy;
  return row;
}
/* A row's processes, oldest first by start, those whose start is not known last. */
const byStart = (list) => list.slice().sort((a, b) => (a.startedAt || Infinity) - (b.startedAt || Infinity) || a.pid - b.pid);

/*
 * Calls `onChange()` when the processes that have conversations open in the Claude Code folder of `env` change: a
 * record of the sessions folder is written or removed (fs.watch, where it works), or a process that has a record stops
 * or starts, which the folder is read for every `everyMs`. The process of another machine's record (one sharing this
 * home folder) runs there: a local process with its pid starting or stopping changes nothing. Returns { dispose }.
 */
function watchOpen({ env = process.env, onChange, everyMs = 3000, alive = isAlive } = {}) {
  const dir = path.join(claudeDir(env), 'sessions');
  const look = () => {
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)).sort(); } catch (_) { return ''; }
    return names.map((n) => {
      let rec = null;
      try { rec = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { rec = null; }
      const pid = Number(n.slice(0, -5));
      return `${n}:${rec && typeof rec.sessionId === 'string' ? rec.sessionId : ''}:${rec && rec.status ? rec.status : ''}:${rec && claudeRecordElsewhere(rec.pidDomain) ? 'away' : alive(pid) ? 1 : 0}`;
    }).join('|');
  };
  let seen = look();
  let soon = null;
  const check = () => { const now = look(); if (now !== seen) { seen = now; try { onChange(); } catch (_) { /* the listener's own */ } } };
  const timer = setInterval(check, everyMs);
  if (timer.unref) timer.unref();
  let watcher = null;
  try {
    watcher = fs.watch(dir, () => { if (soon) return; soon = setTimeout(() => { soon = null; check(); }, 300); if (soon.unref) soon.unref(); });
    watcher.on('error', () => { try { watcher.close(); } catch (_) { /* closed */ } watcher = null; });
  } catch (_) { watcher = null; }
  return { dispose() { clearInterval(timer); if (soon) clearTimeout(soon); if (watcher) { try { watcher.close(); } catch (_) { /* closed */ } } } };
}

/* Whether process `pid` runs (EPERM: it runs as another user). */
const isAlive = processAlive;

module.exports = { SESSION_ID, claudeDir, homeOf, projectsDir, projectName, projectFolders, folderProjects, transcriptsIn, inside, folderKey, aliasesOf, transcriptOf, keepWatched, transcriptCopies,
  rootFolders, recentOf, recentOfPaced, WORKTREES_NAME,
  liveCopy, duplicatesOf, entryOf, folderOfCopy, fromProjectName, startFolderOf,
  summarize, summaryKept, setListFolder, flushList, FACTS, sidecarTitleOf, setOlderFile, flushOlder, branchOf, worktreeOf, wordsOf, list, recentTranscripts, kindOf, isBackground, listKindOf, byUser, notByUser, newestBefore, copiesOf, copyNotes, STALE_GAP_MS, historyOf, userMessagesOf, recordOf, costSoFar: history.costSoFar, shownText, appendTitle, removeTranscript,
  openProcesses, statusOfPids, openElsewhere, turnOf, WAIT_KINDS, placeOf, TOWER_HOST_PLACE, HERE, processRow, byStart, ttyOf, isAlive, BACKGROUND, HUMAN_ORIGIN_FROM, SETTLED_MS, lasted, terminalEnvOf, tmuxSessionOf, terminalOf,
  jobNameOf, watchOpen, asksForTools, measure, sessionFilesOf, PLAN_DATA, PLAN_SUFFIXES, planDirOf, planFilesOf, removePlanFiles, userTitleOf,
  createWindowsAncestry, windowsAncestry, windowsTerminalOf, parseWindowsTable, windowsParent, WIN_TABLE_SCRIPT, WIN_TABLE_MS };
