// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What rewinding a Claude Code conversation's files to before one of the user's messages would do (the program's
 * rewind_files, the code half of its Rewind): each file it would change, and how, from what the file is now to what it
 * would be, as a unified diff.
 *
 * The program keeps a checkpoint for each user message, when it is started with
 * CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING, in two kinds of transcript record:
 *   - file-history-snapshot, written as the message is sent, named by the message's uuid: a backup of each file the
 *     session tracks so far, as it is then;
 *   - file-history-delta, written when the message's turn first changes a file with a file tool (Edit, Write,
 *     MultiEdit, NotebookEdit), naming the message in snapshotMessageId: the backup of that one file, made just
 *     before the change. (Older versions wrote these as file-history-snapshot records of the message with
 *     isSnapshotUpdate.)
 * A backup is { backupFileName, version, backupTime, realParentDir }, the file kept under
 * <Claude Code folder>/file-history/<session>/<backupFileName>; a null backupFileName is a file that did not exist.
 * Files are named by their path relative to the folder the session works in, or by their absolute path.
 *
 * Rewinding to before a message puts back every file the session tracks: one that its checkpoint has as it is there,
 * one first changed after it as it was before that first change (its lowest version; when that is past the first
 * version and a Write created the file before it, the file did not exist). A file a shell command or a
 * subagent changed and no file tool of the session did is not tracked and stays as it is; a change a shell command made
 * to a file before a file tool first changed it is in that file's backup, and stays.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { editScript, hunksOf } = require('./line-diff');

/* A file larger than this, either side, is compared but not diffed. */
const MAX_BYTES = 4 * 1024 * 1024;
const MARK = '"file-history-';

/*
 * The checkpoint of a transcript record: { kind, message, entries } with kind 'snapshot', 'update' (a snapshot record
 * with isSnapshotUpdate) or 'delta', `message` the uuid of the user message it belongs to ('' when the record does not
 * say), and each entry { path, name, version, at, parentDir }, `name` null for a file that did not exist; null for any
 * other record. A backup whose name is neither a name nor null is left out.
 */
function checkpointOf(r) {
  if (!r || typeof r !== 'object') return null;
  const at0 = Date.parse(r.timestamp || '') || 0;
  const entry = (p, b) => {
    if (typeof p !== 'string' || !p || !b || typeof b !== 'object') return null;
    if (b.backupFileName !== null && !(typeof b.backupFileName === 'string' && b.backupFileName)) return null;
    return { path: p, name: b.backupFileName, version: Number(b.version) || 0, at: Date.parse(b.backupTime || '') || at0, parentDir: typeof b.realParentDir === 'string' ? b.realParentDir : '' };
  };
  if (r.type === 'file-history-snapshot') {
    const s = r.snapshot;
    if (!s || typeof s !== 'object' || !s.trackedFileBackups || typeof s.trackedFileBackups !== 'object') return null;
    const message = String(r.messageId || s.messageId || '');
    const entries = Object.entries(s.trackedFileBackups).map(([p, b]) => entry(p, b)).filter(Boolean);
    return { kind: r.isSnapshotUpdate === true ? 'update' : 'snapshot', message, entries };
  }
  if (r.type === 'file-history-delta') {
    const e = entry(r.trackingPath, r.backup);
    return e ? { kind: 'delta', message: String(r.snapshotMessageId || ''), entries: [e] } : null;
  }
  return null;
}

/* The file a Write created, from its record in a transcript: { kind: 'made', path, at } with `path` as the record
   gives it, resolved in the record's folder when it is relative; null for any other record. */
function madeOf(r) {
  const u = r && r.type === 'user' && r.toolUseResult;
  if (!u || typeof u !== 'object' || u.type !== 'create' || typeof u.filePath !== 'string' || !u.filePath) return null;
  const p = path.isAbsolute(u.filePath) || typeof r.cwd !== 'string' ? u.filePath : path.resolve(r.cwd, u.filePath);
  return { kind: 'made', path: p, at: Date.parse(r.timestamp || '') || 0 };
}

/* The checkpoint records of a transcript and the files its Writes created (madeOf), in order. A transcript that
   cannot be read has none. */
async function readCheckpoints(transcript) {
  const out = [];
  if (!transcript) return out;
  let stream;
  try { stream = fs.createReadStream(transcript, { encoding: 'utf8' }); } catch (_) { return out; }
  const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const l of lines) {
      const made = l.includes('"toolUseResult"') && l.includes('"create"');
      if (!made && !l.includes(MARK)) continue;
      let r;
      try { r = JSON.parse(l); } catch (_) { continue; }
      const c = made ? madeOf(r) : checkpointOf(r);
      if (c) out.push(c);
    }
  } catch (_) { /* what was read is all there is */ } finally { lines.close(); stream.destroy(); }
  return out;
}

/*
 * The checkpoints of the records: `byMessage` the entries of each message's checkpoint by path (a snapshot record's
 * and the deltas of its turn), `order` the paths in the order the session first tracked them, `first` each path's
 * lowest version, `made` the time each file a Write created was first created, by its path as its record gives it.
 */
function timelineOf(records) {
  const byMessage = new Map();
  const order = [];
  const first = new Map();
  const made = new Map();
  for (const c of records) {
    if (c.kind === 'made') { if (!made.has(c.path)) made.set(c.path, c.at); continue; }
    let at = byMessage.get(c.message);
    if (!at) { at = new Map(); byMessage.set(c.message, at); }
    for (const e of c.entries) {
      at.set(e.path, e);
      const f = first.get(e.path);
      if (!f) order.push(e.path);
      if (!f || e.version < f.version) first.set(e.path, e);
    }
  }
  return { byMessage, order, first, made };
}

/*
 * What is at `file` now: { kind, buf, mode, nlink, link } with kind 'file' (its bytes in `buf`), 'missing' or 'other'
 * (not a regular file, or not readable). A symbolic link is read through, as the program compares it; `link` says
 * it is one, and a link to nothing is 'other'.
 */
function readNow(file) {
  let link = false;
  try { link = fs.lstatSync(file).isSymbolicLink(); } catch (e) { return { kind: e && e.code === 'ENOENT' ? 'missing' : 'other', link }; }
  let st;
  try { st = fs.statSync(file); } catch (_) { return { kind: 'other', link }; }
  if (!st.isFile()) return { kind: 'other', link };
  try { return { kind: 'file', buf: fs.readFileSync(file), mode: st.mode, nlink: st.nlink, link }; } catch (_) { return { kind: 'other', link }; }
}
/* A backup's bytes, or null when it cannot be read. */
function readBackup(file) {
  try { return fs.readFileSync(file); } catch (_) { return null; }
}

/* The text of `buf`, or null when it is not text: a NUL in its first 8000 bytes, UTF-16LE after its byte order mark. */
function textOf(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le', 2);
  if (buf.subarray(0, 8000).includes(0)) return null;
  const t = buf.toString('utf8');
  return t.charCodeAt(0) === 0xfeff ? t.slice(1) : t;
}

/* git's name for a blob, shortened. */
const blobOf = (buf) => crypto.createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex').slice(0, 7);
const modeOf = (mode) => ((mode || 0) & 0o111 ? '100755' : '100644');

/* `file` for the list: relative to `cwd` when it is in it, else absolute. */
function shownAs(file, cwd) {
  if (cwd) {
    const rel = path.relative(cwd, file);
    if (rel && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)) return rel;
  }
  return file;
}

/*
 * Whether the program refuses to write `file` (what it logs as "Refusing to touch"): the path is a symbolic link, is
 * not a regular file or has another hard link; where its folder should be there is a file or a link to nothing; or its
 * folder is not the real folder the backup was made in (`parentDir`, "parent directory moved"). A folder that is gone
 * is made again, so it is the real path it would have then that is compared.
 */
function refused(file, now, parentDir) {
  if (now.link || now.kind === 'other' || (now.kind === 'file' && now.nlink > 1)) return true;
  let dir = path.dirname(file);
  const rest = [];
  for (;;) {
    let there = false;
    try { fs.lstatSync(dir); there = true; } catch (_) { /* not there */ }
    if (there) {
      let st = null;
      try { st = fs.statSync(dir); } catch (_) { /* a link to nothing */ }
      if (!st || !st.isDirectory()) return true;
      break;
    }
    const up = path.dirname(dir);
    if (up === dir) return false;
    rest.unshift(path.basename(dir));
    dir = up;
  }
  if (!parentDir) return false;
  let real;
  try { real = fs.realpathSync(dir); } catch (_) { return false; }
  return path.resolve(real, ...rest) !== path.resolve(parentDir);
}

/* The counts and the unified diff from `now` to `want` (buffers, null for no file) of the file named `name`. */
function patchOf(name, status, now, want) {
  const was = now.buf || Buffer.alloc(0), will = want || Buffer.alloc(0);
  if (was.length > MAX_BYTES || will.length > MAX_BYTES) return { additions: 0, deletions: 0, patch: '' };
  const a = textOf(was), b = textOf(will);
  if (a === null || b === null) return { additions: 0, deletions: 0, patch: '' };
  const { hunks, added, removed } = hunksOf(editScript(a, b));
  const p = name.split(path.sep).join('/').replace(/^\/+/, '');
  const head = [`diff --git a/${p} b/${p}`];
  if (status === 'added') head.push('new file mode 100644');
  if (status === 'deleted') head.push(`deleted file mode ${modeOf(now.mode)}`);
  head.push(`index ${now.buf ? blobOf(was) : '0000000'}..${want ? blobOf(will) : '0000000'}${status === 'modified' ? ` ${modeOf(now.mode)}` : ''}`);
  if (hunks) head.push(status === 'added' ? '--- /dev/null' : `--- a/${p}`, status === 'deleted' ? '+++ /dev/null' : `+++ b/${p}`);
  return { additions: added, deletions: removed, patch: `${head.join('\n')}\n${hunks}` };
}

/*
 * What rewinding the files of session `sessionId` to before its user message `messageUuid` would do, from the session's
 * transcript `transcript`, its backups under <configDir>/file-history/<sessionId>/ and the folder `cwd` it works in:
 * [{ file, status, additions, deletions, patch }], one for each file that differs from what the rewind would make it,
 * in the order the session first tracked them; `file` is relative to `cwd` when it is in it. `status`:
 *   'modified'  the file is put back as it was;
 *   'added'     the file is gone and comes back (with its folder, if that is gone too);
 *   'deleted'   the file was made after the message and goes;
 *   'skipped'   the program will not write it, and it stays as it is: the path is a symbolic link or is not a regular
 *               file, has another hard link, or its folder has moved; and a file that would go stays while any other
 *               file cannot be put back;
 *   'unknown'   its backup cannot be read, so it cannot be put back.
 * `additions` and `deletions` are the lines the rewind adds and removes, and `patch` a unified diff from what the file
 * is now to what it would be (`--- a/<file>`, `+++ b/<file>`, /dev/null for a side with no file). A file that is not
 * text or is larger than MAX_BYTES, and a skipped or unknown one, has no counts and an empty patch. Rejects with code
 * 'noCheckpoint' when the message has no checkpoint, as the program answers then.
 */
async function filesAt({ configDir, sessionId, transcript, messageUuid, cwd } = {}) {
  const { byMessage, order, first, made } = timelineOf(await readCheckpoints(transcript));
  const target = messageUuid ? byMessage.get(String(messageUuid)) : null;
  if (!target) throw Object.assign(new Error('No file checkpoint found for this message.'), { code: 'noCheckpoint' });
  const dir = path.join(configDir || '', 'file-history', String(sessionId || ''));
  const base = cwd ? path.resolve(cwd) : '';
  const out = [];
  const done = new Set();
  for (const p of order) {
    let e = target.get(p) || first.get(p);
    const file = path.isAbsolute(p) ? path.normalize(p) : path.resolve(base || path.sep, p);
    if (done.has(file)) continue;
    done.add(file);
    /* Its first checkpoint is past the first version and a Write created it before: it did not exist. */
    if (!target.has(p) && e.version > 1 && e.name !== null && made.has(file) && made.get(file) <= (e.at || Infinity)) e = { ...e, name: null };
    const name = shownAs(file, base);
    const want = e.name === null ? null : readBackup(path.join(dir, e.name));
    const now = readNow(file);
    const row = (status, more) => out.push({ file: name, status, additions: 0, deletions: 0, patch: '', ...more });
    if (e.name !== null && want === null) { row('unknown'); continue; }
    if (want === null ? now.kind === 'missing' : now.kind === 'file' && now.buf.equals(want)) continue;
    if (refused(file, now, e.parentDir)) { row('skipped'); continue; }
    const status = want === null ? 'deleted' : now.kind === 'missing' ? 'added' : 'modified';
    row(status, patchOf(name, status, now, want));
  }
  /* The program removes no file while another could not be put back. */
  if (out.some((f) => f.status === 'unknown')) {
    for (const f of out) if (f.status === 'deleted') Object.assign(f, { status: 'skipped', additions: 0, deletions: 0, patch: '' });
  }
  return out;
}

module.exports = { filesAt, checkpointOf, madeOf, readCheckpoints, timelineOf, textOf, MAX_BYTES };
