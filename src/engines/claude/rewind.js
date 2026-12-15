// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Rewinding a Claude Code conversation to before one of the user's messages, as Claude Code's own panel does it: the
 * code (the files the program's checkpoints say changed after that message are put back, through its rewind_files
 * request), the conversation (a copy that goes on from before the message and takes the original's place), or both.
 *
 * The program answers a dry run with { canRewind, filesChanged, insertions, deletions }: the absolute paths of the files
 * a rewind would change, and the lines it would add and remove across them. With no checkpoint for the message it
 * answers { canRewind: false, error }. A rewind is answered with { canRewind, skippedLinks }, the number of files it
 * left alone because a link or a changed folder made putting them back unsafe. Either answer may also carry
 * skippedForFailedBackup, the number of files the rewind does not restore or delete because their backup failed, which
 * Claude Code's panel says in its box before the rewind.
 *
 * As in the panel, a message's code can be rewound only when the dry run found a checkpoint and files that differ from
 * it now; the conversation can always be. The files a stage lists come from checkpoint-diff.js when it is there (each
 * file's status and lines, and its patch); without it, from the dry run: each file as 'modified', unless it is gone now
 * and the rewind brings it back ('added'), with the dry run's lines when it names one file and no patch. A status and
 * the lines say what the rewind does to the file, as the program's insertions and deletions do.
 */
const fs = require('fs');
const path = require('path');

/* What each file of a rewind becomes, from the program's checkpoints; a stage falls back on the dry run's list when it
   cannot read them. */
const checkpointDiff = require('./checkpoint-diff');

const MODES = Object.freeze(['both', 'code', 'conversation']);
/* Claude Code's panel's words for a rewind that skipped files, after their number. */
const SKIPPED_WHY = 'the tracked path is (or became) a link or other non-regular file, its directory changed since the checkpoint, '
  + 'it is behind a link in a folder that sandboxed commands can write, or its backup could not be safely read';
/* What a rewind does to a file (checkpoint-diff.js): skipped is a file the program will not write, unknown one whose
   backup cannot be read. */
const STATUSES = Object.freeze(['added', 'deleted', 'modified', 'skipped', 'unknown']);

const count = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

/* What the panel says once the code was rewound, `skipped` the files the program left alone. */
function doneText(skipped) {
  const n = count(skipped);
  if (!n) return 'Code rewind successful';
  return `Code rewind completed, but ${n} ${n === 1 ? 'file was' : 'files were'} skipped: ${SKIPPED_WHY}`;
}

/* What the panel says when the code could not be rewound, with the program's reason when it gave one. */
function failedText(reason) {
  const r = String(reason || '').trim();
  return r ? `Couldn’t rewind code: ${r}` : 'Couldn’t rewind code';
}

/* A dry run's answer as { canRewind, error, filesChanged, insertions, deletions, skippedForFailedBackup }. */
function checkOf(answer) {
  const a = answer && typeof answer === 'object' ? answer : {};
  const error = typeof a.error === 'string' ? a.error.trim() : '';
  const files = Array.isArray(a.filesChanged) ? [...new Set(a.filesChanged.filter((f) => typeof f === 'string' && f))] : [];
  return { canRewind: a.canRewind === true && !error, error, filesChanged: files, insertions: count(a.insertions), deletions: count(a.deletions),
    skippedForFailedBackup: count(a.skippedForFailedBackup) };
}

/* A rewind's answer as { ok, error, skippedLinks, skippedForFailedBackup }. */
function doneOf(answer) {
  const a = answer && typeof answer === 'object' ? answer : {};
  const error = typeof a.error === 'string' ? a.error.trim() : '';
  return { ok: a.canRewind === true && !error, error, skippedLinks: count(a.skippedLinks), skippedForFailedBackup: count(a.skippedForFailedBackup) };
}

/* The modes a page can confirm for a message after its dry run `check`, as the panel offers them. */
function modesOf(check) {
  const code = !!check && check.canRewind === true && check.filesChanged.length > 0;
  return code ? MODES.slice() : ['conversation'];
}

/* `file` as a page shows it: relative to the conversation's folder when it is in it. */
function shownPath(file, cwd) {
  const f = String(file || '');
  if (!cwd || !path.isAbsolute(f)) return f;
  const rel = path.relative(cwd, f);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : f;
}

const exists = (f) => { try { fs.lstatSync(f); return true; } catch (_) { return false; } };

/*
 * What a stage of a rewind of the code shows, { files, insertions, deletions }: `files` [{ file, status, additions,
 * deletions, patch }] and the lines the rewind adds and removes across them. `at` is what checkpoint-diff.js filesAt()
 * takes ({ configDir, sessionId, transcript, messageUuid, cwd }); `diff`, for checks, is a module in its place. With
 * its files the totals are theirs, without the files the program will not write or cannot restore, since the dry run
 * counts those too; without them the files are the dry run's and so are the totals.
 */
async function stageOf(check, at = {}, { diff = checkpointDiff } = {}) {
  const none = { files: [], insertions: check ? check.insertions : 0, deletions: check ? check.deletions : 0 };
  if (!check || !check.canRewind || !check.filesChanged.length) return none;
  const cwd = at.cwd || '';
  if (diff && typeof diff.filesAt === 'function') {
    let list = null;
    try { list = await diff.filesAt(at); } catch (_) { list = null; }
    if (Array.isArray(list)) {
      const files = list.filter((f) => f && typeof f.file === 'string' && f.file).map((f) => ({
        file: shownPath(f.file, cwd), status: STATUSES.includes(f.status) ? f.status : 'modified',
        additions: count(f.additions), deletions: count(f.deletions), patch: typeof f.patch === 'string' ? f.patch : '',
      }));
      const done = files.filter((f) => f.status !== 'skipped' && f.status !== 'unknown');
      return { files, insertions: done.reduce((n, f) => n + f.additions, 0), deletions: done.reduce((n, f) => n + f.deletions, 0) };
    }
  }
  const one = check.filesChanged.length === 1;
  const files = check.filesChanged.map((f) => ({
    file: shownPath(f, cwd), status: path.isAbsolute(f) && !exists(f) ? 'added' : 'modified',
    additions: one ? check.insertions : 0, deletions: one ? check.deletions : 0, patch: '',
  }));
  return { files, insertions: check.insertions, deletions: check.deletions };
}

/* The files of stageOf() alone. */
async function filesOf(check, at, opts) {
  return (await stageOf(check, at, opts)).files;
}

/* The conversation's event for a rewind of its code, the panel's line after it. */
function noticeOf(skipped, at) {
  return { type: 'other', kind: 'codeRewind', title: doneText(skipped), detail: { skippedLinks: count(skipped) }, at };
}

module.exports = { MODES, STATUSES, SKIPPED_WHY, doneText, failedText, checkOf, doneOf, modesOf, stageOf, filesOf, noticeOf, shownPath };
