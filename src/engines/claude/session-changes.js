// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files a Claude Code conversation changed, each as it was before the conversation first changed it and as it is on
 * disk now, as Claude Code's own panel shows them in its session changes: a multi-file diff, and the lines added and
 * removed beside the conversation's title. They are the files of its file tools (Edit, Write, MultiEdit, NotebookEdit),
 * and those its shell commands changed in a git repository in auto or bypass permissions mode (command-changes.js).
 *
 * What a file was before comes from the first of these that has it:
 *   - the program's file checkpoints: the copy it keeps of a file before the session first changes it, under
 *     <Claude Code folder>/file-history/<session>/, named in the transcript's file-history-snapshot and
 *     file-history-delta records (checkpoint-diff.js; a backup named null is a file that did not exist), else found by
 *     its name, the first 16 hex digits of the SHA-256 of the file's path with @v<version> after it, the lowest version
 *     being the earliest. The program keeps them when it is started with CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING, as
 *     Claude Code's panel starts it (extras.js);
 *   - the program's account of a call (tool_use_result live, toolUseResult in a transcript): the whole file before the
 *     call (originalFile, original_file for NotebookEdit, originalFileContents for MultiEdit), and for a Write of a new
 *     file (type 'create') no file. The transcript leaves the text out of a large file; the live message has it.
 * The earliest record of a file decides; one whose text is not known leaves the file's state 'unknown'.
 * A command's copy (command-copies.jsonl beside the checkpoints, kept by command-changes.js or by Claude Code's panel)
 * says what a file was when a command first changed it, with the time the command started; between it and any other
 * record of the file the earlier one decides, as Claude Code's panel takes the earliest. A copy names the file by its
 * real path, which is shown under the conversation's folder when it lies in it, so that a file both a file tool and a
 * command changed is one file. A file only commands changed is left out where it cannot be compared (not text, too
 * large, unknown or a link), as the panel leaves it out, where a file tool's is listed so.
 *
 * A transcript is read on from where the count before stopped, CHUNK bytes at a time and without blocking, so that a
 * transcript of any size costs a piece and its longest record, not its size: only the lines that hold a call's
 * result or a checkpoint record are parsed, and the part of a last line not yet written whole waits for the next count.
 * A count and a file's sides asked for at once read each transcript once between them.
 *
 * count() compares each file with what it was: 'created', 'modified', 'deleted' or 'unchanged', with the lines added
 * and removed (line-diff.js). A file larger than MAX_BYTES, or one that is not text, is 'tooLarge' or 'binary'. The
 * summary lists the files that are not unchanged, sorted by path:
 *   { files: [{ path, state, added, removed }], added, removed, at }
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { countLines } = require('./line-diff');
const { checkpointOf, textOf: textOfBuf, MAX_BYTES } = require('./checkpoint-diff');
const { readCopies, COPIES } = require('./command-changes');

const MAX_FILES = 2000;
const PATH_KEYS = Object.freeze(['filePath', 'file_path', 'notebook_path', 'notebookPath']);
const BEFORE_KEYS = Object.freeze(['originalFile', 'original_file', 'originalFileContents']);
/* How long a burst of changes waits before the files are compared. */
const SETTLE_MS = 300;
/* How much of a transcript is read at a time. */
const CHUNK = 4 << 20;
/* What a line holds when it is parsed: a call's result, or a checkpoint record. */
const WANTED = Object.freeze(['"toolUseResult"', '"file-history-']);

/* The path and the text before of a call's result `r` (the program's account of an Edit, Write, MultiEdit or
   NotebookEdit): { path, before } with `before` a string, null for a new file, or undefined when it does not say;
   null when the result is not one of those. */
function changeOf(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const file = PATH_KEYS.map((k) => r[k]).find((v) => typeof v === 'string' && v);
  if (!file) return null;
  const isWrite = r.type === 'create' || r.type === 'update';
  const isEdit = typeof r.oldString === 'string' || Array.isArray(r.edits) || 'new_source' in r || 'cell_id' in r || Array.isArray(r.structuredPatch);
  if (!isWrite && !isEdit) return null;
  if (r.type === 'create') return { path: file, before: null };
  const text = BEFORE_KEYS.map((k) => r[k]).find((v) => typeof v === 'string');
  return { path: file, before: text };
}

/* The name the program gives the checkpoint of `file`, without its version. */
const backupStem = (file) => crypto.createHash('sha256').update(file).digest('hex').slice(0, 16);

/* The file's text, or { missing }, { tooLarge }, { binary }. */
function readNow(file) {
  let st;
  try { st = fs.statSync(file); } catch (e) { return { missing: true }; }
  if (!st.isFile()) return { missing: true };
  if (st.size > MAX_BYTES) return { tooLarge: true, stamp: `${st.size}:${st.mtimeMs}` };
  let buf;
  try { buf = fs.readFileSync(file); } catch (_) { return { missing: true }; }
  return textOf(buf, `${st.size}:${st.mtimeMs}`);
}
function textOf(buf, stamp = '') {
  const text = textOfBuf(buf);
  return text === null ? { binary: true, stamp } : { text, stamp };
}
const isLink = (file) => { try { return fs.lstatSync(file).isSymbolicLink(); } catch (_) { return false; } };

/*
 * opts:
 *   sessionId()     the conversation's id
 *   transcript()    its transcript file, '' while it has none
 *   configDir()     its Claude Code folder
 *   cwd             the folder it works in, which a checkpoint's relative path is in
 *   onChange(s)     hears the summary whenever it differs from the one before
 *   timers          optional { setTimeout, clearTimeout }, for checks
 */
function createSessionChanges(opts) {
  const { sessionId, transcript, configDir, onChange = () => {} } = opts;
  const timers = opts.timers || { setTimeout, clearTimeout };
  const cwd = () => (typeof opts.cwd === 'function' ? opts.cwd() : opts.cwd) || '';
  /* What each file was before, by path: { kind: 'text', text } | { kind: 'none' } | { kind: 'backup', file } |
     { kind: 'unknown' }, with `at` the time of its record and `version` for a checkpoint. */
  const known = new Map();
  /* How far each transcript was read, by file: { at, rest }, `at` the bytes taken and `rest` the pieces of a last line
     not yet written whole. */
  const read = new Map();
  /* The read of each transcript going on, by file, which another read of it waits for. */
  const reading = new Map();
  let last = null;
  /* The summary of no files is not heard: a conversation that changed nothing has nothing to say. */
  let lastKey = JSON.stringify([[], 0, 0]);
  let timer = null;
  let running = null;
  /* The counts of each file, by path, while the file and what it was stay the same. */
  const counted = new Map();

  const resolve = (p, base) => (path.isAbsolute(p) ? p : path.resolve(base || cwd() || '/', p));
  /* A checkpoint says what the file was when the session first changed it: it outranks any other record. */
  const isCheckpoint = (b) => b.kind === 'backup' || b.fromSnapshot === true;
  /* Whether `made`, a Write's account that it created the file, comes before checkpoint `c` of a version past the
     first: the checkpoint of the file from before the Write is missing, and the file did not exist then. */
  const madeBefore = (made, c) => made.kind === 'none' && !isCheckpoint(made) && isCheckpoint(c) && (c.version || 0) > 1 && (made.at || 0) <= (c.at || Infinity);
  /* Keeps candidate `b` for `file` when it is earlier than the one kept: a checkpoint before any other record, and of
     two checkpoints the lower version, but a Write that created the file before a checkpoint past the first version
     (madeBefore); of two other records the earlier, and of two as early the one with the text. */
  /* The plan a conversation writes in plan mode, <Claude Code folder>/plans/<name>.md, is not one of its changes: Claude
     Code's panel leaves it out of the session's changes. */
  const isPlanFile = (file) => {
    const dir = configDir ? configDir() : '';
    return !!dir && path.extname(file) === '.md' && path.dirname(file) === path.join(dir, 'plans');
  };
  /* The files a record other than a command's copy names. */
  const byTools = new Set();
  const offer = (file, b) => {
    if (!file || isPlanFile(file)) return;
    if (!b.command) byTools.add(file);
    const had = known.get(file);
    if (!had) { if (known.size < MAX_FILES) known.set(file, b); return; }
    if (had.command || b.command) {
      if ((b.at || Infinity) < (had.at || Infinity)) known.set(file, b);
      return;
    }
    if (isCheckpoint(had) || isCheckpoint(b)) {
      if (madeBefore(had, b)) return;
      if (madeBefore(b, had) || !isCheckpoint(had) || (isCheckpoint(b) && (b.version || 0) < (had.version || 0))) known.set(file, b);
      return;
    }
    const ha = had.at || Infinity, ba = b.at || Infinity;
    if (ba < ha || (ba === ha && had.kind === 'unknown' && b.kind !== 'unknown')) known.set(file, b);
  };
  const offerResult = (r, at, base) => {
    const c = changeOf(r);
    if (!c) return;
    offer(resolve(c.path, base), c.before === null ? { kind: 'none', at } : typeof c.before === 'string' ? { kind: 'text', text: c.before, at } : { kind: 'unknown', at });
  };

  /* A record of the transcript, or of a subagent's. */
  const take = (r) => {
    if (!r || typeof r !== 'object') return;
    const at = Date.parse(r.timestamp || '') || 0;
    if (r.type === 'user' && r.toolUseResult) offerResult(r.toolUseResult, at, r.cwd);
    const c = checkpointOf(r);
    if (c) {
      const dir = path.join(configDir() || '', 'file-history', sessionId());
      for (const e of c.entries) {
        const file = resolve(e.path, r.cwd);
        if (e.name === null) offer(file, { kind: 'none', at: e.at, version: e.version, fromSnapshot: true });
        else offer(file, { kind: 'backup', file: path.join(dir, e.name), version: e.version, at: e.at });
      }
    }
  };
  /* A whole line of a transcript, a Buffer: the record it holds, when it may tell of a change. */
  const takeLine = (line) => {
    if (!WANTED.some((w) => line.indexOf(w) >= 0)) return;
    try { take(JSON.parse(line.toString('utf8'))); } catch (_) { /* not a record */ }
  };
  /* Reads what was added to `file` since it was last read, CHUNK bytes at a time; a read that fails leaves the rest
     to the next count. */
  const readFrom = async (file) => {
    let size;
    try { size = (await fs.promises.stat(file)).size; } catch (_) { return; }
    const r = read.get(file) || { at: 0, rest: [] };
    read.set(file, r);
    if (size < r.at) { r.at = 0; r.rest = []; }
    if (size === r.at) return;
    let fh;
    try {
      fh = await fs.promises.open(file, 'r');
      const buf = Buffer.allocUnsafe(Math.min(CHUNK, size - r.at));
      while (r.at < size) {
        const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, size - r.at), r.at);
        if (!bytesRead) break;
        const data = buf.subarray(0, bytesRead);
        let from = 0, nl;
        while ((nl = data.indexOf(0x0a, from)) >= 0) {
          const part = data.subarray(from, nl);
          if (r.rest.length) { takeLine(Buffer.concat([...r.rest, part])); r.rest = []; } else if (part.length) takeLine(part);
          from = nl + 1;
        }
        /* The buffer is read into again: the start of a line it ends with is kept as a copy. */
        if (from < bytesRead) r.rest.push(Buffer.from(data.subarray(from)));
        r.at += bytesRead;
      }
    } catch (_) { /* read on from here next time */ } finally { if (fh) await fh.close().catch(() => {}); }
  };
  const readOn = (file) => {
    const next = (reading.get(file) || Promise.resolve()).then(() => readFrom(file));
    reading.set(file, next);
    return next.finally(() => { if (reading.get(file) === next) reading.delete(file); });
  };
  const readTranscripts = async () => {
    const file = transcript();
    if (!file) return;
    await readOn(file);
    const subs = path.join(file.replace(/\.jsonl$/, ''), 'subagents');
    let names = [];
    try { names = fs.readdirSync(subs).filter((n) => n.endsWith('.jsonl')); } catch (_) { names = []; }
    for (const n of names) await readOn(path.join(subs, n));
  };
  /* The checkpoints of files no snapshot record names, found by their names. */
  const findBackups = () => {
    const dir = path.join(configDir() || '', 'file-history', sessionId());
    let names = [];
    try { names = fs.readdirSync(dir); } catch (_) { return; }
    const stems = new Map();
    for (const n of names) {
      const m = /^([0-9a-f]{16})@v(\d+)$/.exec(n);
      if (!m) continue;
      const v = Number(m[2]);
      const had = stems.get(m[1]);
      if (!had || v < had.v) stems.set(m[1], { v, n });
    }
    for (const [file, b] of known) {
      if (b.kind === 'backup' || b.fromSnapshot || b.command) continue;
      const hit = stems.get(backupStem(file));
      if (hit) offer(file, { kind: 'backup', file: path.join(dir, hit.n), version: hit.v, at: b.at });
    }
  };
  /* The real path `p` as it lies under the conversation's folder, when it does and that folder's path has links in
     it; else `p`. */
  let realCwd = { of: '', real: '' };
  const shownOf = (p) => {
    const base = cwd();
    if (!base) return p;
    if (realCwd.of !== base) { let real = base; try { real = fs.realpathSync.native(base); } catch (_) { real = base; } realCwd = { of: base, real }; }
    if (realCwd.real === base) return p;
    const rel = path.relative(realCwd.real, p);
    return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? path.join(base, rel) : p;
  };
  /* The copies of the files commands changed, read again whenever their list has changed. */
  let copiesRead = '';
  const readCommandCopies = () => {
    const dir = path.join(configDir() || '', 'file-history', sessionId());
    const list = path.join(dir, COPIES);
    let stamp = '';
    try { const st = fs.statSync(list); stamp = `${list}:${st.size}:${st.mtimeMs}`; } catch (_) { return; }
    if (stamp === copiesRead) return;
    copiesRead = stamp;
    for (const l of readCopies(list).lines) {
      offer(shownOf(l.path), l.name === null ? { kind: 'none', at: l.at, command: true } : { kind: 'backup', file: path.join(dir, l.name), at: l.at, command: true });
    }
  };
  /* Whether only commands changed `file`. */
  const byCommandsAlone = (file, b) => !!b.command && !byTools.has(file);

  /* The text file `file` was before: { text } , { none }, { unknown } or { tooLarge }/{ binary }. */
  const beforeOf = (b) => {
    if (b.kind === 'text') return { text: b.text };
    if (b.kind === 'none') return { none: true };
    if (b.kind === 'backup') {
      let buf;
      try { const st = fs.statSync(b.file); if (st.size > MAX_BYTES) return { tooLarge: true }; buf = fs.readFileSync(b.file); } catch (_) { return { unknown: true }; }
      return textOf(buf);
    }
    return { unknown: true };
  };
  const identity = (b) => (b.kind === 'backup' ? `b:${b.file}` : b.kind === 'text' ? `t:${b.text.length}:${b.at || 0}` : b.kind);

  const compareOne = (file, b) => {
    const now = readNow(file);
    const alone = byCommandsAlone(file, b);
    const key = `${alone ? 'c:' : ''}${identity(b)}|${now.stamp || (now.missing ? 'missing' : '')}`;
    const kept = counted.get(file);
    if (kept && kept.key === key) return kept.row;
    const was = beforeOf(b);
    let row;
    if (alone && (was.unknown || was.tooLarge || was.binary || now.tooLarge || now.binary || isLink(file))) row = { path: file, state: 'unchanged', added: 0, removed: 0 };
    else if (was.unknown) row = { path: file, state: 'unknown', added: 0, removed: 0 };
    else if (was.tooLarge || now.tooLarge) row = { path: file, state: 'tooLarge', added: 0, removed: 0 };
    else if (was.binary || now.binary) row = { path: file, state: 'binary', added: 0, removed: 0 };
    else if (was.none && now.missing) row = { path: file, state: 'unchanged', added: 0, removed: 0 };
    else if (was.none) row = { path: file, state: 'created', ...pick(countLines(null, now.text)) };
    else if (now.missing) row = { path: file, state: 'deleted', ...pick(countLines(was.text, null)) };
    else if (was.text === now.text) row = { path: file, state: 'unchanged', added: 0, removed: 0 };
    else row = { path: file, state: 'modified', ...pick(countLines(was.text, now.text)) };
    counted.set(file, { key, row });
    return row;
  };
  const pick = (c) => ({ added: c.added, removed: c.removed });

  const count = () => {
    if (running) return running;
    running = Promise.resolve().then(async () => {
      await readTranscripts();
      findBackups();
      readCommandCopies();
      const files = [];
      for (const [file, b] of known) { const row = compareOne(file, b); if (row.state !== 'unchanged') files.push(row); }
      files.sort((x, y) => (x.path < y.path ? -1 : x.path > y.path ? 1 : 0));
      const s = { files, added: files.reduce((n, f) => n + f.added, 0), removed: files.reduce((n, f) => n + f.removed, 0), at: Date.now() };
      const key = JSON.stringify([s.files, s.added, s.removed]);
      /* A count that finds the same keeps the summary it had, its time too. */
      if (key === lastKey && last) return last;
      last = s;
      if (key !== lastKey) { lastKey = key; try { onChange(s); } catch (_) { /* the listener's own */ } }
      return s;
    }).finally(() => { running = null; });
    return running;
  };

  return {
    /* A message of the program's: the result of a file tool's call is a change. */
    note(msg) {
      if (!msg || msg.type !== 'user' || !msg.tool_use_result) return false;
      if (!changeOf(msg.tool_use_result)) return false;
      offerResult(msg.tool_use_result, Date.parse(msg.timestamp || '') || Date.now());
      this.schedule();
      return true;
    },
    /* Compares again once a burst of changes has settled. */
    schedule() {
      if (timer) timers.clearTimeout(timer);
      timer = timers.setTimeout(() => { timer = null; count().catch(() => {}); }, SETTLE_MS);
      if (timer && timer.unref) timer.unref();
    },
    count,
    /* The summary of the last count, or null before the first. */
    summary: () => last,
    /* A file's two sides for a diff: { path, state, before, now }, `before` null for a file that did not exist or
       whose text is not known, `now` null for one that is gone; null for a file the conversation did not change. */
    async text(file) {
      await readTranscripts();
      findBackups();
      readCommandCopies();
      const b = known.get(String(file || ''));
      if (!b) return null;
      const row = compareOne(file, b);
      const was = beforeOf(b);
      const now = readNow(file);
      return { path: file, state: row.state, before: typeof was.text === 'string' ? was.text : null, now: typeof now.text === 'string' ? now.text : null };
    },
    dispose() { if (timer) timers.clearTimeout(timer); timer = null; },
  };
}

module.exports = { createSessionChanges, changeOf, backupStem, MAX_BYTES };
