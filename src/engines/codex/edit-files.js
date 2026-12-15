// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files of an approval to edit files, as Codex's panel lists them on its card: each file with its path (and where a
 * move takes it), how many lines it adds and removes, and the change as a unified diff to unfold, or that the change is
 * too large to preview, past PREVIEW_MAX characters, as that panel judges it.
 *
 * filesOf(changes) takes the changes of a fileChange item, [{ path, kind: { type, move_path }, diff }], where `diff` is
 * the unified diff of an update and the content of a file added or deleted; legacyFilesOf(fileChanges) takes the
 * { [path]: { type, content | unified_diff, move_path } } of Codex's first protocol. Each gives
 * [{ path, movePath?, kind ('add', 'delete' or 'update'), added, removed, tooLarge?: true, patch? }].
 */

const PREVIEW_MAX = 1048576;

const linesOf = (text) => { const t = String(text || ''); if (!t) return 0; return t.split('\n').length - (t.endsWith('\n') ? 1 : 0); };

/* Lines added and removed by a unified diff, its file headers left out. */
function countDiff(diff) {
  let added = 0, removed = 0;
  for (const l of String(diff || '').split('\n')) {
    if (l.startsWith('+++ ') || l.startsWith('--- ')) continue;
    if (l.startsWith('+')) added++;
    else if (l.startsWith('-')) removed++;
  }
  return { added, removed };
}

/* The change as a git-style unified diff, or null past PREVIEW_MAX. */
function patchOf(file, kind, body, to) {
  if (4 * file.length > PREVIEW_MAX || String(body || '').length > PREVIEW_MAX) return null;
  if (kind === 'update') {
    const d = String(body || '').trimStart();
    let head = d.startsWith('diff --git ') ? '' : `diff --git a/${file} b/${to || file}\n`;
    if (d.startsWith('@@') || d === '') head += `--- a/${file}\n+++ b/${to || file}\n`;
    return head.length + d.length > PREVIEW_MAX ? null : head + d;
  }
  const add = kind === 'add';
  const top = `diff --git a/${file} b/${file}\n${add ? 'new' : 'deleted'} file mode 100644\n--- ${add ? '/dev/null' : `a/${file}`}\n+++ ${add ? `b/${file}` : '/dev/null'}`;
  const content = String(body || '');
  if (!content) return top;
  const ends = content.endsWith('\n');
  const lines = (ends ? content.slice(0, -1) : content).split('\n');
  const mark = add ? '+' : '-';
  const out = `${top}\n@@ ${add ? `-0,0 +1,${lines.length}` : `-1,${lines.length} +0,0`} @@\n${mark}${lines.join(`\n${mark}`)}${ends ? '\n' : '\n\\ No newline at end of file\n'}`;
  return out.length > PREVIEW_MAX ? null : out;
}

function fileOf(file, kind, body, movePath) {
  const k = kind === 'add' || kind === 'delete' ? kind : 'update';
  const counts = k === 'update' ? countDiff(body) : k === 'add' ? { added: linesOf(body), removed: 0 } : { added: 0, removed: linesOf(body) };
  const patch = patchOf(file, k, body, movePath);
  return { path: file, ...(movePath ? { movePath } : {}), kind: k, ...counts, ...(patch === null ? { tooLarge: true } : { patch }) };
}

function filesOf(changes) {
  return (Array.isArray(changes) ? changes : []).filter((c) => c && typeof c.path === 'string' && c.path)
    .map((c) => fileOf(c.path, (c.kind && c.kind.type) || 'update', c.diff, (c.kind && c.kind.move_path) || ''));
}

function legacyFilesOf(fileChanges) {
  return Object.entries(fileChanges && typeof fileChanges === 'object' ? fileChanges : {})
    .map(([file, c]) => fileOf(file, (c && c.type) || 'update', c && (c.type === 'update' ? c.unified_diff : c.content), (c && c.move_path) || ''));
}

module.exports = { filesOf, legacyFilesOf, countDiff, PREVIEW_MAX };
