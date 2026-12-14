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
 * A transcript's title comes from its last rename (a custom-title record), else from the last title Claude Code gave
 * it (ai-title), else from its first prompt. A rename counts wherever it is: when the tail holds none, the transcript is
 * read back from there for one (olderTitles), as Claude Code itself lets no generated title replace a rename. Records of subagents (isSidechain), the ones Claude Code adds for the
 * model only (isMeta) and the messages the user did not type (history.js originOf) are not prompts of the conversation.
 * Its replay is history.js's.
 *
 * The list of a folder is read from the project folders of that folder and of the folders below it (folderProjects),
 * under the name Claude Code gives the folder and under the one it gives the folder's real path, since a process
 * started in a folder reached through a symbolic link names its project folder after the real path.
 *
 * Sessions no person started are not listed: `claude -p` runs, `claude --bg` sessions and Claude Code's daemon
 * sessions (kindOf). The program the engine runs for a chat page writes its transcripts as a `claude -p` run does,
 * entry point sdk-cli and prompts marked as given to the SDK, so a caller says which of those to list all the same.
 *
 * Every Claude Code process that has a conversation open keeps a file in the sessions folder, <pid>.json, naming its
 * session id and, where the system gives one, the start time of the process (procStart; on Linux the clock ticks since
 * boot of /proc/<pid>/stat). A conversation named in the file of a live process is open in that process (a terminal or
 * Claude Code's own panel) and is not started again here: two processes writing one transcript interleave their
 * records. A live process whose start time is not the one in the file is a later process given the same pid, and the
 * conversation is not open in it. The file's entry point and session kind say what the process is (placeOf), and its
 * status whether a turn runs in it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { userText } = require('./mapper');
const { startOf, sameStart, isAlive: processAlive, descendsFrom } = require('./processes');
const { claudeRecordElsewhere } = require('./machine');
const history = require('./history');

const { originOf, shownText } = history;

const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME_MAX = 200;
const HEAD_BYTES = 65536;
const TAIL_BYTES = 256 * 1024;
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

function projectName(cwd) {
  return String(cwd || '').replace(/[^a-zA-Z0-9]/g, '-');
}

function projectFolders(cwd, { env = process.env, platform = process.platform } = {}) {
  const name = fold(projectName(cwd), platform);
  if (!name) return [];
  const root = projectsDir(env);
  let entries;
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch (_) { return []; }
  const out = [];
  for (const e of entries) {
    const n = fold(e.name, platform);
    const match = name.length <= NAME_MAX ? n === name : n.startsWith(name.slice(0, NAME_MAX) + '-');
    if (match && (e.isDirectory() || e.isSymbolicLink())) out.push(path.join(root, e.name));
  }
  return out;
}

/* `folder` and its real path where that differs, each once. */
function aliasesOf(folder, realpath = fs.realpathSync.native || fs.realpathSync) {
  const out = [String(folder)];
  try { const r = realpath(folder); if (r && r !== folder) out.push(r); } catch (_) { /* not there */ }
  return out;
}

/* Whether `dir` is `folder` or below it, by name; case-insensitive on Windows and macOS. */
function inside(dir, folder, platform = process.platform) {
  if (!dir || !folder) return false;
  const P = platform === 'win32' ? path.win32 : path.posix;
  const norm = (p) => {
    let s = P.normalize(String(p));
    if (platform === 'win32') s = s.replace(/\//g, '\\');
    return fold(s.length > 1 ? s.replace(/[\\/]+$/, '') : s, platform);
  };
  const d = norm(dir), f = norm(folder);
  return d === f || d.startsWith(f.endsWith(P.sep) ? f : f + P.sep);
}

/*
 * The project folders that may hold conversations started in `folder` or below it: the one named after it and those
 * whose names start with that name and a dash, for the folder and for its real path. A name says nothing of where a
 * path's separators were, so a folder beside it whose name begins the same way (`app` and `app-old`) comes too; the
 * transcripts' own cwd tells them apart. [{ dir, folder }], `folder` the form of the path its name is from.
 */
function folderProjects(folder, { env = process.env, platform = process.platform, realpath } = {}) {
  const root = projectsDir(env);
  let entries;
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch (_) { return []; }
  const out = [];
  for (const form of aliasesOf(folder, realpath)) {
    const name = fold(projectName(form), platform);
    if (!name || /^-+$/.test(name)) continue;
    const head = name.slice(0, NAME_MAX);
    for (const e of entries) {
      if (!e.isDirectory() && !e.isSymbolicLink()) continue;
      const n = fold(e.name, platform);
      const match = name.length <= NAME_MAX ? n === name || n.startsWith(name + '-') : n.startsWith(head + '-');
      if (match && !out.some((x) => x.dir === path.join(root, e.name))) out.push({ dir: path.join(root, e.name), folder: form });
    }
  }
  return out;
}

/* The transcripts in `dirs`: [{ id, file, mtimeMs, size }], most recently written first. */
function transcriptsIn(dirs) {
  const out = [];
  for (const dir of dirs) {
    let names;
    try { names = fs.readdirSync(dir); } catch (_) { continue; }
    for (const n of names) {
      if (!n.endsWith('.jsonl') || !SESSION_ID.test(n.slice(0, -6))) continue;
      const file = path.join(dir, n);
      try { const st = fs.statSync(file); out.push({ id: n.slice(0, -6), file, mtimeMs: st.mtimeMs, size: st.size }); } catch (_) { /* gone */ }
    }
  }
  return out.sort((a, b) => b.mtimeMs - a.mtimeMs);
}

/* Looks for the transcript of `sessionId` in the project folders of `cwd` first, then in all of them. */
function transcriptOf(sessionId, { cwd = '', env = process.env, platform = process.platform } = {}) {
  if (!SESSION_ID.test(String(sessionId || ''))) return '';
  const file = `${sessionId}.jsonl`;
  for (const dir of cwd ? projectFolders(cwd, { env, platform }) : []) {
    if (fs.existsSync(path.join(dir, file))) return path.join(dir, file);
  }
  let entries;
  try { entries = fs.readdirSync(projectsDir(env)); } catch (_) { return ''; }
  for (const n of entries) {
    const p = path.join(projectsDir(env), n, file);
    if (fs.existsSync(p)) return p;
  }
  return '';
}

function promptOf(rec) {
  const line = userText(contentOf(rec)).replace(/<[^>]+>[^<]*<\/[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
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
/* The last custom-title and ai-title of the bytes from `from` back to `to`, a custom title ending the search. */
function titlesBack(fd, from, to) {
  const out = { custom: '', ai: '' };
  let pos = from, carry = '';
  while (pos > to && !out.custom) {
    const len = Math.min(OLDER_CHUNK, pos - to);
    const b = Buffer.alloc(len);
    const n = fs.readSync(fd, b, 0, len, pos - len);
    pos -= len;
    const lines = (b.toString('utf8', 0, n) + carry).split('\n');
    carry = pos > to ? lines.shift() : '';
    for (let i = lines.length - 1; i >= 0 && !out.custom; i--) {
      const l = lines[i];
      if (!l || l[0] !== '{') continue;
      if (l.includes('"type":"custom-title"')) { const r = parse(l); if (r && typeof r.customTitle === 'string' && r.customTitle.trim()) out.custom = r.customTitle.trim(); }
      else if (!out.ai && l.includes('"type":"ai-title"')) { const r = parse(l); if (r && typeof r.aiTitle === 'string' && r.aiTitle.trim()) out.ai = r.aiTitle.trim(); }
    }
  }
  return out;
}
function olderTitles(fd, file, end, st) {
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
  if (!olderSeen.has(key) && olderSeen.size >= 500) olderSeen.delete(olderSeen.keys().next().value);
  olderSeen.set(key, out);
  return out;
}

/* Reads a transcript's head and tail for its { id, title, createdAt, lastActiveAt, lastUserAt, lastReplyAt, cwd,
   startCwd, background }: `cwd` the folder its last message was written in and `startCwd` its first one, `background`
   saying that no person started the session (kindOf); null when it has no messages. */
function summarize(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const read = (at, len) => { const b = Buffer.alloc(len); const n = fs.readSync(fd, b, 0, len, at); return b.toString('utf8', 0, n); };
    const out = { id: path.basename(file, '.jsonl'), title: '', createdAt: 0, lastActiveAt: 0, lastUserAt: 0, lastReplyAt: 0, cwd: '', startCwd: '' };
    let first = '', custom = '', ai = '', messages = false, headTyped = 0;
    const headLen = Math.min(size, HEAD_BYTES);
    const head = read(0, headLen).split('\n');
    if (headLen < size) head.pop();
    for (const l of head) {
      const r = l && l[0] === '{' ? parse(l) : null;
      if (!r) continue;
      if (!out.createdAt && timeOf(r)) out.createdAt = timeOf(r);
      if (!out.cwd && typeof r.cwd === 'string') out.cwd = out.startCwd = r.cwd;
      if (isMessage(r)) messages = true;
      if (isTyped(r)) { if (!first) first = promptOf(r); headTyped = timeOf(r) || headTyped; }
    }
    const tailLen = Math.min(size, TAIL_BYTES);
    const tail = read(size - tailLen, tailLen).split('\n');
    if (tailLen < size) tail.shift();
    for (let i = tail.length - 1; i >= 0; i--) {
      const l = tail[i];
      if (!l || l[0] !== '{') continue;
      if (!custom && l.includes('"type":"custom-title"')) { const r = parse(l); if (r && typeof r.customTitle === 'string') custom = r.customTitle.trim(); continue; }
      if (!ai && l.includes('"type":"ai-title"')) { const r = parse(l); if (r && typeof r.aiTitle === 'string') ai = r.aiTitle.trim(); continue; }
      const isUser = l.includes('"type":"user"'), isReply = l.includes('"type":"assistant"');
      if ((isUser || isReply) && (!out.lastActiveAt || (isUser && !out.lastUserAt) || (isReply && !out.lastReplyAt))) {
        const r = parse(l);
        if (!isMessage(r)) continue;
        messages = true;
        if (!out.lastActiveAt) { out.lastActiveAt = timeOf(r); if (typeof r.cwd === 'string' && r.cwd) out.cwd = r.cwd; }
        if (r.type === 'assistant' && !out.lastReplyAt) out.lastReplyAt = timeOf(r);
        if (!out.lastUserAt && isTyped(r)) out.lastUserAt = timeOf(r);
      }
    }
    if (!messages) return null;
    /* No rename in the tail: one before it still names the conversation. */
    if (!custom && tailLen < size) {
      const older = olderTitles(fd, file, size - tailLen, fs.fstatSync(fd));
      custom = older.custom;
      if (!ai) ai = older.ai;
    }
    /* A transcript's records of model requests can be long enough that its tail holds no typed message; the head's
       last one is then the latest known. */
    if (!out.lastUserAt) out.lastUserAt = headTyped;
    out.title = custom || ai || first;
    if (!out.lastActiveAt) out.lastActiveAt = out.createdAt;
    out.background = isBackground(file);
    return out;
  } catch (_) {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
}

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
   it. */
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
    fd = fs.openSync(file, 'r');
    const st = fs.fstatSync(fd);
    for (const most of [HEAD_BYTES, KIND_BYTES]) {
      const size = Math.min(st.size, most);
      const b = Buffer.alloc(size);
      const n = fs.readSync(fd, b, 0, size, 0);
      /* The last piece has no line end: it is the end of a part read, or a record still being written. */
      const lines = b.toString('utf8', 0, n).split('\n').slice(0, -1);
      const kind = kindOfLines(lines);
      if (kind !== undefined) return kind;
      if (n >= st.size) return lines.some((l) => l.includes('"parentUuid":')) && now - st.mtimeMs >= SETTLED_MS ? '' : null;
    }
    return '';
  } catch (_) {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch (_) { /* closed */ }
  }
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
 * read once.
 */
const kinds = new Map();
function kindOf(file, { now = Date.now() } = {}) {
  if (kinds.has(file)) return kinds.get(file);
  const kind = readKind(file, now);
  if (kind !== null) kinds.set(file, kind);
  return kind;
}

const isBackground = (file) => BACKGROUND.has(kindOf(file));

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
 * The transcripts of every project folder, most recently written first, at most `limit`: [{ id, file, mtimeMs, size }].
 * Background sessions (kindOf) are left out, but for those `keep(id)` says to list all the same. Beyond the folders'
 * listings and the files' stats, only the head of a transcript not read before is read, for its kind.
 */
function recentTranscripts({ env = process.env, limit = 200, keep = () => false } = {}) {
  const root = projectsDir(env);
  let dirs;
  try { dirs = fs.readdirSync(root, { withFileTypes: true }); } catch (_) { return []; }
  const out = [];
  for (const d of dirs) {
    if (!d.isDirectory() && !d.isSymbolicLink()) continue;
    const dir = path.join(root, d.name);
    let names;
    try { names = fs.readdirSync(dir); } catch (_) { continue; }
    for (const n of names) {
      if (!n.endsWith('.jsonl') || !SESSION_ID.test(n.slice(0, -6))) continue;
      const file = path.join(dir, n);
      try { const st = fs.statSync(file); out.push({ id: n.slice(0, -6), file, mtimeMs: st.mtimeMs, size: st.size }); } catch (_) { /* gone */ }
    }
  }
  const shown = [];
  for (const t of out.sort((a, b) => b.mtimeMs - a.mtimeMs)) {
    if (shown.length >= limit) break;
    if (keep(t.id) || !isBackground(t.file)) shown.push(t);
  }
  return shown;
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

/* Deletes a conversation's transcript and the folder beside it that holds its subagents' and tools' files. */
function removeTranscript(file) {
  fs.rmSync(file, { force: true });
  const dir = file.replace(/\.jsonl$/, '');
  if (dir !== file && SESSION_ID.test(path.basename(dir))) fs.rmSync(dir, { recursive: true, force: true });
}

/*
 * The live processes that have a conversation open, by session id: a Map of id to [{ pid, kind, entrypoint, status,
 * cwd }], in the order of their pids, read from the sessions folder. `kind` is 'interactive', 'bg' or a daemon's,
 * `status` 'busy' while a turn runs in it. `alive(pid)` says whether a process runs, and `start(pid)` gives its start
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
      cwd: typeof rec.cwd === 'string' ? rec.cwd : '', machine: away });
  }
  for (const { sessionId, ...p } of found.sort((a, b) => a.pid - b.pid)) {
    if (!out.has(sessionId)) out.set(sessionId, []);
    out.get(sessionId).push(p);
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

/*
 * Where a process of openProcesses() has the conversation open, as a session list row's `elsewhere` entry: { kind,
 * label, detail, running }, `label` a few words that read after "open in". `kind` is 'vscode' for a process that
 * another window of this extension drives (`drivenElsewhere(pid)`), whose window the session list can bring forward;
 * Claude Code's own panel is 'other', since that window's session list does not show it; then 'desktop' for Claude
 * Desktop, 'exec' for a `claude --bg` session, a daemon, a `claude -p` run or another Agent SDK program, and
 * 'terminal' for claude run in a terminal, named by its terminal where `tty(pid)` reads one.
 */
function placeOf(p, { drivenElsewhere = () => false, tty = ttyOf, home = os.homedir() } = {}) {
  const e = String(p.entrypoint || ''), k = String(p.kind || '');
  const at = (kind, label) => {
    const folder = p.cwd && home && (p.cwd === home || p.cwd.startsWith(home + path.sep)) ? `~${p.cwd.slice(home.length)}` : p.cwd;
    return { kind, label, detail: [`pid ${p.pid}`, ...(folder ? [`in ${folder}`] : [])], running: p.status === 'busy' };
  };
  if (p.machine) return at('other', 'another machine sharing this home folder');
  if (drivenElsewhere(p.pid)) return at('vscode', 'another VS Code window');
  if (e === 'claude-vscode') return at('other', 'Claude Code\'s panel');
  if (e.startsWith('claude-desktop') || e === 'local-agent') return at('desktop', 'Claude Desktop');
  if (k === 'bg') return at('exec', 'a claude --bg session');
  if (k === 'daemon' || k === 'daemon-worker') return at('exec', 'a Claude Code daemon');
  if (e === 'sdk-cli') return at('exec', 'a claude -p run');
  if (SDK.test(e)) return at('exec', 'an Agent SDK program');
  if (e === 'cli') { const t = tty(p.pid); return at('terminal', t ? `terminal ${t}` : 'a terminal'); }
  return at('other', 'another Claude Code process');
}

/* Whether process `pid` runs (EPERM: it runs as another user). */
const isAlive = processAlive;

module.exports = { SESSION_ID, claudeDir, homeOf, projectsDir, projectName, projectFolders, folderProjects, transcriptsIn, inside, aliasesOf, transcriptOf,
  summarize, list, recentTranscripts, kindOf, isBackground, historyOf, userMessagesOf, recordOf, costSoFar: history.costSoFar, shownText, appendTitle, removeTranscript,
  openProcesses, openElsewhere, placeOf, ttyOf, isAlive, BACKGROUND, HUMAN_ORIGIN_FROM, SETTLED_MS };
