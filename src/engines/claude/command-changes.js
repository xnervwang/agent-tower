// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files a shell command of a Claude Code conversation changed, which Claude Code's panel counts among the session's
 * changes from 2.1.348 on: a Bash call made while the session is in auto or bypass permissions mode, in a folder of a git
 * repository. They are the files of that repository's working tree as git sees them: a tracked file changed or removed,
 * and a new file the repository does not ignore. An ignored file and a file outside the repository are not counted, and
 * neither is a command in a folder of no repository or in another mode. A rename counts as the old name removed and the
 * new one created. What a file was before is its content when the command started: for a file with changes that were
 * not committed, that content, not the committed version.
 *
 * The program calls the hooks below (hooks, which the engine gives the program in its initialize request as the editor's
 * tools give theirs) before each Bash call and after it ends, whether the command succeeded (PostToolUse) or failed
 * (PostToolUseFailure). Their input gives the session's permission mode at that moment and the folder the command runs
 * in. Before the call the working tree is written to a tree in an index and an object store of this engine's own,
 * seeded with the repository's index so that only the files changed since are read again, and after it to another tree;
 * the differences between the two trees are the files the command changed. Nothing is written to the repository: the
 * index and the objects are in a folder of their own under the temporary folder, kept for the repository while the
 * conversation lasts (dispose() removes it). The repository's filter drivers (Git LFS and the like) are not run, so a
 * copy holds the file's bytes as they were on disk. A command run in the background, whose call returns while it goes
 * on, and a call that ended without its hook (an interrupted one) are compared when the turn ends (settle()). The
 * snapshots of one repository are taken one at a time; a repository whose snapshot takes longer than GIT_MS is given up
 * on for the conversation, so that each of its commands no longer waits for one.
 *
 * Each file is kept the first time a command changes it, where and as Claude Code's panel keeps it: a copy of what it
 * was, <Claude Code folder>/file-history/<session>/<16 hex digits>@v0, named in a file-history-delta line of
 * command-copies.jsonl in the same folder, with backupFileName null for a file that did not exist and backupTime the
 * time the command started (session-changes.js reads them). A file whose earlier content is not text, larger than
 * MAX_BYTES, a symbolic link or a submodule is not kept. Nor is a file that the editor's record (createEditorRecord())
 * says the user, or another conversation, changed after the command started: saved in the editor, written by another
 * conversation, or created, removed or renamed in the editor in a way that leaves it as it is now.
 *
 * inheritCopies() gives a fork the copies its original kept up to the fork's last message.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { textOf, MAX_BYTES } = require('./checkpoint-diff');

/* The permission modes in which a command's changes count, and the tools that run commands. */
const MODES = Object.freeze(['auto', 'bypassPermissions']);
const TOOLS = Object.freeze(['Bash']);
/* The hooks' ids, which only this host and the program it starts read. */
const BEFORE = 'session_changes_command_before';
const AFTER = 'session_changes_command_after';
const CONTINUE = Object.freeze({ continue: true });
/* How long one git command of a snapshot may take. */
const GIT_MS = 10000;
/* The most files one command adds, and the most a session keeps, as Claude Code's panel keeps them. */
const MAX_COMMAND_FILES = 500;
const MAX_KEPT = 5000;
const COPIES = 'command-copies.jsonl';
const COPY_NAME = /^[0-9a-f]{16}@v0$/;
/* Settings for the git commands of a snapshot: no file system monitor, split index or untracked cache, which would
   write beside the repository's own index, no automatic maintenance, and no refusal of a file for its line ends. */
const FLAGS = Object.freeze(['-c', 'core.fsmonitor=false', '-c', 'core.splitIndex=false', '-c', 'core.untrackedCache=false', '-c', 'gc.auto=0',
  '-c', 'maintenance.auto=false', '-c', 'core.safecrlf=false', '-c', 'advice.addEmbeddedRepo=false']);
/* A tree entry that is a symbolic link or a submodule. */
const NOT_FILE = Object.freeze(['120000', '160000']);

/* The snapshot folders in use in this process, removed when it exits if nothing removed them before. */
const LIVE = new Set();
let exitHooked = false;
const keepLive = (dir) => {
  LIVE.add(dir);
  if (exitHooked) return;
  exitHooked = true;
  process.once('exit', () => { for (const d of LIVE) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (_) { /* gone */ } } });
};

/* Whether paths differ only in case here, as the file system of Windows and macOS takes them. */
const FOLDS = process.platform === 'win32' || process.platform === 'darwin';
const keyOf = (p) => { const n = path.resolve(String(p)).normalize('NFC'); return FOLDS ? n.toLowerCase() : n; };
/* `p` with its folder's links resolved; `p` when its folder is not there. */
const realOf = (p) => { try { return path.join(fs.realpathSync.native(path.dirname(p)), path.basename(p)); } catch (_) { return p; } };

/*
 * What happened to files outside a conversation's commands, by file, for telling a command's changes from them:
 *   noteWritten(files, at, session)  the files were written at `at`, saved in the editor (session '') or by conversation
 *                                    `session`'s tools or commands;
 *   noteMoved(removed, created, at)  files and folders removed and created in the editor (a rename is both) at `at`;
 *   explains(file, since, session)   whether the change of `file` since `since` is one of those: written since then by
 *                                    the user or another conversation, or removed or created since then, itself or a
 *                                    folder it is in, so that it is as that left it (gone after a removal; there and
 *                                    unchanged since a creation).
 * Each map keeps the latest MAX entries, under the file's path as given and with its folder's links resolved.
 */
function createEditorRecord({ max = 1000 } = {}) {
  const written = new Map();
  const moved = new Map();
  const put = (m, p, v) => {
    if (typeof p !== 'string' || !path.isAbsolute(p)) return;
    for (const k of new Set([keyOf(p), keyOf(realOf(p))])) { m.delete(k); m.set(k, v); }
    while (m.size > max) m.delete(m.keys().next().value);
  };
  const list = (x) => (Array.isArray(x) ? x : []);
  return {
    noteWritten(files, at, session = '') { for (const f of list(files)) put(written, f, { at: Number(at) || 0, session: String(session || '') }); },
    noteMoved(removed, created, at) {
      for (const f of list(removed)) put(moved, f, { at: Number(at) || 0, removal: true });
      for (const f of list(created)) put(moved, f, { at: Number(at) || 0, removal: false });
    },
    explains(file, since, session = '') {
      const w = written.get(keyOf(file));
      if (w && w.session !== String(session || '') && w.at >= since) return true;
      let r = null;
      for (let p = path.resolve(file); p !== path.dirname(p); p = path.dirname(p)) {
        const m = moved.get(keyOf(p));
        if (m && m.at >= (r ? r.at : since)) r = m;
      }
      if (!r) return false;
      let st = null;
      try { st = fs.lstatSync(file); } catch (_) { st = null; }
      return st ? !r.removal && Math.floor(st.ctimeMs) <= r.at : r.removal;
    },
  };
}

/* The paths command-copies.jsonl `file` names, and its lines: { paths: Set, lines: [{ path, name, at, line }] }. */
function readCopies(file) {
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return { paths: new Set(), lines: [] }; }
  const lines = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let r = null;
    try { r = JSON.parse(line); } catch (_) { continue; }
    if (!r || r.type !== 'file-history-delta' || typeof r.trackingPath !== 'string' || !r.trackingPath || !r.backup || typeof r.backup !== 'object') continue;
    const name = r.backup.backupFileName;
    if (name !== null && !(typeof name === 'string' && COPY_NAME.test(name))) continue;
    lines.push({ path: r.trackingPath, name, at: Date.parse(r.backup.backupTime || '') || 0, line });
  }
  return { paths: new Set(lines.map((l) => l.path)), lines };
}

/*
 * The copies conversation `from` kept of the files its commands changed up to `until` (ms), given to its fork `to`: each
 * copy linked (else copied) into the fork's file-history folder and named in its command-copies.jsonl, as Claude Code's
 * panel gives a fork the copies of its original. A copy the fork already names is left as it is.
 */
async function inheritCopies({ configDir, from, to, until = Infinity, log = () => {} }) {
  if (!configDir || !from || !to || from === to) return 0;
  const src = path.join(configDir, 'file-history', from);
  const dst = path.join(configDir, 'file-history', to);
  const had = readCopies(path.join(dst, COPIES)).paths;
  const out = [];
  for (const l of readCopies(path.join(src, COPIES)).lines) {
    if (l.at > until || had.has(l.path)) continue;
    await fs.promises.mkdir(dst, { recursive: true });
    if (l.name) {
      try { await fs.promises.link(path.join(src, l.name), path.join(dst, l.name)); } catch (e) {
        if (e.code === 'ENOENT') { log(`a fork skips the copy ${l.name}: it is not there`); continue; }
        if (e.code !== 'EEXIST') {
          try { await fs.promises.copyFile(path.join(src, l.name), path.join(dst, l.name)); } catch (e2) { log(`the copy ${l.name} could not be given to the fork: ${e2.message}`); continue; }
        }
      }
    }
    had.add(l.path);
    out.push(l.line);
  }
  if (out.length) await fs.promises.appendFile(path.join(dst, COPIES), `${out.join('\n')}\n`);
  return out.length;
}

/*
 * The command changes of one conversation.
 *   configDir()   its Claude Code folder; sessionId() its session, for a hook whose input names none
 *   record        the engine's createEditorRecord(), or null
 *   onChange()    called once a command's files have been kept
 *   env           the environment git runs in (this process's), without its GIT_ variables
 * Gives { hooks, settle(), dispose(), pending() }: hooks as conversation.js takes them (payload for initialize, owns()
 * and call() for the program's hook_callback requests), settle() compares the calls left waiting, and pending() counts
 * them, for checks.
 */
function createCommandChanges({ configDir = () => '', sessionId = () => '', record = null, onChange = () => {}, log = () => {}, env = process.env,
  git = 'git', gitMs = GIT_MS, tmpdir = os.tmpdir, now = Date.now } = {}) {
  /* The index and objects of this engine's own for each repository, by its top folder: { dir, repo, queue, gaveUp }. */
  const repos = new Map();
  /* The calls not compared yet, by call id: { top, tree, at, session, background }. */
  const waiting = new Map();
  let disposed = false;

  const baseEnv = () => {
    const e = {};
    for (const [k, v] of Object.entries(env || {})) if (typeof v === 'string' && !/^GIT_/i.test(k)) e[k] = v;
    return { ...e, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' };
  };
  /* One git command: { ok, timedOut, out (a Buffer), err }. */
  const run = (args, cwd, extra = {}, input = '') => new Promise((resolve) => {
    let child;
    try {
      child = cp.execFile(git, args, { cwd, env: { ...baseEnv(), ...extra }, timeout: gitMs, maxBuffer: 256 << 20, encoding: 'buffer', windowsHide: true },
        (err, stdout, stderr) => resolve({ ok: !err, timedOut: !!(err && err.killed), out: stdout || Buffer.alloc(0), err: String(stderr || (err && err.message) || '').trim() }));
    } catch (e) { resolve({ ok: false, timedOut: false, out: Buffer.alloc(0), err: e.message }); return; }
    if (child.stdin) { child.stdin.on('error', () => {}); child.stdin.end(input); }
  });

  /* The repository folder `cwd` is in: { top, index, objects }, or null when it is in none (or in a .git folder). */
  const repoOf = async (cwd) => {
    if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) return null;
    const r = await run(['rev-parse', '--show-toplevel', '--git-path', 'index', '--git-path', 'objects'], cwd);
    if (!r.ok) return null;
    const [top, index, objects] = r.out.toString('utf8').split('\n');
    return top && index && objects ? { top: path.resolve(top), index: path.resolve(cwd, index), objects: path.resolve(cwd, objects) } : null;
  };
  const ownOf = (repo) => {
    let p = repos.get(repo.top);
    if (p) return p;
    const dir = fs.mkdtempSync(path.join(tmpdir(), 'agent-tower-commands-'));
    fs.mkdirSync(path.join(dir, 'objects'));
    try { fs.copyFileSync(repo.index, path.join(dir, 'index')); } catch (_) { /* a repository with no index yet */ }
    keepLive(dir);
    p = { dir, repo, queue: Promise.resolve(), gaveUp: false };
    repos.set(repo.top, p);
    return p;
  };
  /* Runs `fn` after the git commands of repository `p` that came before it. */
  const serial = (p, fn) => { const next = p.queue.then(fn, fn); p.queue = next.catch(() => {}); return next; };
  const gitEnv = (p) => ({ GIT_INDEX_FILE: path.join(p.dir, 'index'), GIT_OBJECT_DIRECTORY: path.join(p.dir, 'objects'), GIT_ALTERNATE_OBJECT_DIRECTORIES: p.repo.objects });
  /* The settings that turn off each filter driver the repository's configuration names. */
  const noFilters = async (top) => {
    const r = await run(['config', '-z', '--name-only', '--get-regexp', '^filter\\.'], top);
    const names = new Set();
    if (r.ok) for (const k of r.out.toString('utf8').split('\0')) { const m = /^filter\.(.+)\.[^.]+$/.exec(k.trim()); if (m) names.add(m[1]); }
    return [...names].flatMap((n) => ['-c', `filter.${n}.clean=`, '-c', `filter.${n}.smudge=`, '-c', `filter.${n}.process=`, '-c', `filter.${n}.required=false`]);
  };
  /* The tree of repository `p`'s working tree now, or '' when it could not be written. */
  const snapshot = async (p) => {
    const e = gitEnv(p);
    const flags = [...FLAGS, ...await noFilters(p.repo.top)];
    const once = async () => {
      try { fs.rmSync(path.join(p.dir, 'index.lock'), { force: true }); } catch (_) { /* none */ }
      const add = await run([...flags, 'add', '-A', '--ignore-errors'], p.repo.top, e);
      if (add.timedOut) return { timedOut: true, err: add.err };
      const tree = await run([...flags, 'write-tree'], p.repo.top, e);
      return tree.ok ? { id: tree.out.toString('utf8').trim() } : { timedOut: tree.timedOut, err: tree.err || add.err };
    };
    let got = await once();
    /* An index git could not read or write again (of a format this git does not take, or left half written): start it
       again with nothing in it. */
    if (!got.id && !got.timedOut) { try { fs.rmSync(path.join(p.dir, 'index'), { force: true }); } catch (_) { /* gone */ } got = await once(); }
    if (got.timedOut) { p.gaveUp = true; log(`the changes of commands in ${p.repo.top} are not counted in this conversation: git took longer than ${gitMs} ms to read its files`); return ''; }
    if (!got.id || !/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(got.id)) { log(`a command's changes could not be read in ${p.repo.top}: ${got.err || 'no tree'}`); return ''; }
    return got.id;
  };
  /* The entries that differ between trees `a` and `b`: [{ oldMode, newMode, oldId, status, path }], null when git could
     not compare them. */
  const differences = async (p, a, b) => {
    const r = await run(['diff-tree', '-r', '-z', '--no-renames', '--raw', a, b], p.repo.top, gitEnv(p));
    if (!r.ok) return null;
    const parts = r.out.toString('utf8').split('\0');
    const out = [];
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const m = /^:(\d{6}) (\d{6}) ([0-9a-f]+) [0-9a-f]+ ([A-Z])\d*$/.exec(parts[i]);
      if (m) out.push({ oldMode: m[1], newMode: m[2], oldId: m[3], status: m[4], path: parts[i + 1] });
    }
    return out;
  };
  /* The contents of the blobs `ids` no larger than MAX_BYTES, by id. */
  const blobs = async (p, ids) => {
    const e = gitEnv(p);
    const sizes = await run(['cat-file', '--batch-check'], p.repo.top, e, `${ids.join('\n')}\n`);
    if (!sizes.ok) return new Map();
    const small = sizes.out.toString('utf8').split('\n').map((l) => /^([0-9a-f]+) blob (\d+)$/.exec(l)).filter((m) => m && Number(m[2]) <= MAX_BYTES).map((m) => m[1]);
    if (!small.length) return new Map();
    const got = await run(['cat-file', '--batch'], p.repo.top, e, `${small.join('\n')}\n`);
    const out = new Map();
    if (!got.ok) return out;
    const buf = got.out;
    let at = 0;
    while (at < buf.length) {
      const nl = buf.indexOf(0x0a, at);
      if (nl < 0) break;
      const m = /^([0-9a-f]+) blob (\d+)$/.exec(buf.subarray(at, nl).toString('utf8'));
      if (!m) break;
      const size = Number(m[2]);
      out.set(m[1], Buffer.from(buf.subarray(nl + 1, nl + 1 + size)));
      at = nl + 1 + size + 1;
    }
    return out;
  };

  /* Keeps the files of a command that started at `at`: [{ path, before }], `before` a Buffer or null for none. */
  const keep = (files, at, session) => {
    const home = configDir();
    const sid = session || sessionId();
    if (!home || !sid || !files.length) return [];
    const folder = path.join(home, 'file-history', sid);
    const list = path.join(folder, COPIES);
    const { paths } = readCopies(list);
    const lines = [];
    const kept = [];
    for (const f of files) {
      if (paths.has(f.path) || paths.size >= MAX_KEPT) continue;
      let name = null;
      try {
        fs.mkdirSync(folder, { recursive: true });
        if (f.before !== null) {
          name = `${crypto.randomBytes(8).toString('hex')}@v0`;
          fs.writeFileSync(path.join(folder, name), f.before, { flag: 'wx', mode: 0o600 });
        }
      } catch (e) { log(`the copy of ${f.path} from before a command could not be kept: ${e.message}`); continue; }
      paths.add(f.path);
      kept.push(f.path);
      lines.push(JSON.stringify({ type: 'file-history-delta', trackingPath: f.path, backup: { backupFileName: name, version: 1, backupTime: new Date(at).toISOString() } }));
    }
    if (lines.length) {
      try { fs.appendFileSync(list, `${lines.join('\n')}\n`); } catch (e) { log(`the copies of a command's files could not be listed: ${e.message}`); return []; }
    }
    return kept;
  };

  /* Compares the working tree of call `call`'s repository with its tree from before the call. */
  const compare = async (call) => {
    const p = repos.get(call.top);
    if (!p || disposed) return;
    const after = await serial(p, () => snapshot(p));
    if (!after || after === call.tree) return;
    const diff = await serial(p, () => differences(p, call.tree, after));
    if (!diff) return;
    const files = [];
    for (const d of diff) {
      if (files.length >= MAX_COMMAND_FILES) break;
      if (d.status === 'T' || NOT_FILE.includes(d.oldMode) || NOT_FILE.includes(d.newMode)) continue;
      const file = path.join(p.repo.top, d.path);
      if (record && record.explains(file, call.at, call.session)) continue;
      files.push({ path: file, oldId: d.status === 'A' ? null : d.oldId });
    }
    const ids = [...new Set(files.filter((f) => f.oldId).map((f) => f.oldId))];
    const content = ids.length ? await serial(p, () => blobs(p, ids)) : new Map();
    const before = [];
    for (const f of files) {
      if (f.oldId === null) { before.push({ path: f.path, before: null }); continue; }
      const buf = content.get(f.oldId);
      if (buf && textOf(buf) !== null) before.push({ path: f.path, before: buf });
    }
    const kept = keep(before, call.at, call.session);
    if (record) record.noteWritten(before.map((f) => f.path), call.at, call.session || sessionId());
    if (kept.length) { try { onChange(); } catch (_) { /* the listener's own */ } }
  };

  const beforeCall = async (input) => {
    if (disposed || input.hook_event_name !== 'PreToolUse' || !TOOLS.includes(input.tool_name) || !MODES.includes(input.permission_mode)) return;
    const id = typeof input.tool_use_id === 'string' ? input.tool_use_id : '';
    if (!id) return;
    const repo = await repoOf(input.cwd);
    if (!repo || disposed) return;
    const p = ownOf(repo);
    if (p.gaveUp) return;
    const at = now();
    const tree = await serial(p, () => (p.gaveUp ? '' : snapshot(p)));
    if (!tree) return;
    const ti = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
    waiting.set(id, { top: repo.top, tree, at, session: typeof input.session_id === 'string' ? input.session_id : '', background: ti.run_in_background === true });
  };
  const afterCall = async (input) => {
    const id = typeof input.tool_use_id === 'string' ? input.tool_use_id : '';
    const call = waiting.get(id);
    /* A command run in the background goes on after its call returns: it is compared when the turn ends. */
    if (!call || (call.background && input.hook_event_name === 'PostToolUse')) return;
    waiting.delete(id);
    await compare(call);
  };

  const hooks = {
    payload: {
      PreToolUse: [{ matcher: TOOLS.join('|'), hookCallbackIds: [BEFORE] }],
      PostToolUse: [{ matcher: TOOLS.join('|'), hookCallbackIds: [AFTER] }],
      PostToolUseFailure: [{ matcher: TOOLS.join('|'), hookCallbackIds: [AFTER] }],
    },
    owns: (callbackId) => callbackId === BEFORE || callbackId === AFTER,
    async call(callbackId, input) {
      try {
        if (callbackId === BEFORE) await beforeCall(input && typeof input === 'object' ? input : {});
        else if (callbackId === AFTER) await afterCall(input && typeof input === 'object' ? input : {});
      } catch (e) { log(`a command's changes could not be read: ${(e && e.message) || e}`); }
      return CONTINUE;
    },
  };

  return {
    hooks,
    async settle() {
      const calls = [...waiting.values()];
      waiting.clear();
      for (const c of calls) { try { await compare(c); } catch (e) { log(`a command's changes could not be read: ${(e && e.message) || e}`); } }
    },
    pending: () => waiting.size,
    dispose() {
      disposed = true;
      waiting.clear();
      for (const p of repos.values()) p.queue.then(() => { try { fs.rmSync(p.dir, { recursive: true, force: true }); } catch (_) { /* gone */ } LIVE.delete(p.dir); });
      repos.clear();
    },
  };
}

module.exports = { createCommandChanges, createEditorRecord, inheritCopies, readCopies, MODES, TOOLS, BEFORE, AFTER, COPIES, MAX_COMMAND_FILES, MAX_KEPT };
