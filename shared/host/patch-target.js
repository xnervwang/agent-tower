// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/host/patch-target.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Builds status(), apply() and restore() for one patched file in the agent's extension, each taking the folder the
 * agent is installed in. The caller gives the marks, the backup suffix, a pure transform and the hooks below; the steps
 * are the same for every target:
 *
 *   status    'missing', 'patched' (this version's mark), 'outdated' (another version's) or 'clean'
 *   apply     an outdated file is patched again from its backup, which must not carry a mark itself; a clean file has
 *             its backup written first, through a temporary file, because a backup cut short would be put back over the
 *             agent's file by the next restore. If a restore in another window moved the backup over the file since it
 *             was read, the backup is written again from the original that was patched.
 *   restore   the backup must carry no mark and pass the target's check before it is moved over the file in one step
 *
 * Callers keep their marks and backup suffix the same from one version to the next, so that every version of the
 * extension recognises a patch another version wrote.
 *
 * Windows of two versions of the extension can be open at once, and each applies its own patch. A target that gives its
 * `version` and `versionOf` patches an outdated file again only when the patch there is of an older version, or of one
 * it cannot read: a newer version's patch, or another patch of its own version, is left in place, so the two windows do
 * not take turns rewriting the agent's file. Without them any other version's patch is replaced. A version whose
 * target gives neither replaces a newer patch whenever it applies, so a caller that applies again on a timer has to
 * stop once its patch was replaced that way twice, or the two take turns.
 */
const fs = require('fs');
const { writeAtomic, moveBack } = require('./files');

/* -1, 0 or 1 as version `a` is lower than, the same as or higher than `b`, by their dotted numbers. */
function compareVersions(a, b) {
  const p = (v) => String(v || '').split(/[-+]/)[0].split('.').map((x) => Number.parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}

/**
 * spec:
 *   file(dir)                 the patched file
 *   mark                      this version's mark, or a function returning it
 *   anyMark                   what every version's mark starts with, or a list of those: a target whose mark changed
 *                             lists its earlier one too, so that a patch an earlier build wrote is still recognised
 *   backupSuffix              appended to the file's name for its backup
 *   tmpTag, tries             passed to writeAtomic for every write (src/files.js)
 *   transform(original)       { out, chosen } or { error }; never writes
 *   usableBackup(text)        whether a backup can stand for the agent's file
 *   ready(dir)                for 'patched', anything besides the mark that has to be there
 *   quickPatched(dir, file)   optional: true when the part of the file it reads already shows this version's mark;
 *                             status() then says 'patched' once ready() passes, without reading the whole file
 *   beforeWrite(dir)          runs after the backup is written and before the patched file
 *   beforeRestore(dir), afterRestore(dir, result)
 *   version                   optional: this version, or a function returning it, compared by its dotted numbers
 *   versionOf(text)           optional, with `version`: the version whose patch the file's text `text` carries, '' when
 *                             it cannot be read
 *   say                       the messages, each with a default: missing, noBackup, markedBackup, badBackup, newer,
 *                             sameVersion
 */
function patchTarget(spec) {
  const mark = typeof spec.mark === 'function' ? spec.mark : () => spec.mark;
  const write = (file, text) => writeAtomic(file, text, undefined, { tag: spec.tmpTag || '', tries: spec.tries || 1 });
  const say = {
    missing: (file) => `not found at ${file}`,
    noBackup: 'an older patch is present but its backup is missing',
    markedBackup: 'an older patch is present and its backup carries one too',
    badBackup: 'backup is unusable; not restored',
    newer: (v) => `the patch of a newer version (${v}) is in place; left as it is`,
    sameVersion: (v) => `another patch of version ${v} is in place; left as it is`,
    ...spec.say,
  };
  const ownVersion = () => String((typeof spec.version === 'function' ? spec.version() : spec.version) || '');
  const at = (text, file) => (typeof text === 'function' ? text(file) : text);
  const marks = [].concat(spec.anyMark);
  const marked = (text) => marks.some((m) => text.includes(m));

  function status(dir) {
    const file = spec.file(dir);
    if (!fs.existsSync(file)) return 'missing';
    if (spec.quickPatched && spec.quickPatched(dir, file) === true && (!spec.ready || spec.ready(dir))) return 'patched';
    const text = fs.readFileSync(file, 'utf8');
    if (text.includes(mark()) && (!spec.ready || spec.ready(dir))) return 'patched';
    if (marked(text)) return 'outdated';
    return 'clean';
  }

  /** Returns { changed, current, message }; `current` means the file carries this version's patch. A patch left in
      place because of its version adds `newer`, or `tie` for one of this version, naming that version. */
  function apply(dir) {
    const file = spec.file(dir);
    const backup = file + spec.backupSuffix;
    const state = status(dir);
    const no = (message) => ({ changed: false, current: false, message });
    if (state === 'missing') return no(at(say.missing, file));
    if (state === 'patched') return { changed: false, current: true, message: 'already patched' };
    let original;
    if (state === 'outdated' && spec.versionOf && ownVersion()) {
      const theirs = String(spec.versionOf(fs.readFileSync(file, 'utf8')) || '');
      const order = theirs ? compareVersions(theirs, ownVersion()) : -1;
      if (order > 0) return { ...no(at(say.newer, theirs)), newer: theirs };
      if (order === 0) return { ...no(at(say.sameVersion, theirs)), tie: theirs };
    }
    if (state === 'outdated') {
      if (!fs.existsSync(backup)) return no(say.noBackup);
      original = fs.readFileSync(backup, 'utf8');
      if (marked(original)) return no(say.markedBackup);
    } else {
      original = fs.readFileSync(file, 'utf8');
    }
    const r = spec.transform(original);
    if (r.error) return no(r.error);
    if (state === 'clean') write(backup, original);
    if (spec.beforeWrite) spec.beforeWrite(dir);
    write(file, r.out);
    if (!fs.existsSync(backup)) write(backup, original);
    return { changed: true, current: true, message: 'patched' };
  }

  /** Puts the original back and removes the backup. Returns { changed, message }. */
  function restore(dir) {
    if (spec.beforeRestore) spec.beforeRestore(dir);
    const file = spec.file(dir);
    const backup = file + spec.backupSuffix;
    if (!fs.existsSync(backup)) return { changed: false, message: 'nothing to restore' };
    const original = fs.readFileSync(backup, 'utf8');
    if (marked(original)) return { changed: false, message: 'backup is itself patched; not restored' };
    if (!spec.usableBackup(original)) return { changed: false, message: say.badBackup };
    const r = moveBack(backup, file);
    if (spec.afterRestore) spec.afterRestore(dir, r);
    return r;
  }

  return { status, apply, restore, mark };
}

/*
 * Applies every target in order and returns [name, result] pairs. With allOrNothing, one target that does not end up
 * patched has every target restored: Codex's page patch posts to nothing without its host patch. Claude Code's two
 * targets stand alone, each with its own mark and backup.
 */
function applyAll(targets, dir, { allOrNothing = false } = {}) {
  const results = [];
  for (const t of targets) {
    try { results.push([t.name, t.apply(dir)]); } catch (e) { results.push([t.name, { changed: false, current: false, message: e.message }]); }
  }
  if (allOrNothing && results.some(([, r]) => !r.current)) {
    for (const t of targets) { try { t.restore(dir); } catch (_) { /* nothing to restore */ } }
  }
  return results;
}

module.exports = { patchTarget, applyAll };
