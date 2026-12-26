// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A file another process may read while it is replaced is written whole to a file beside it and renamed over it. On
 * Windows that rename fails for a moment while an antivirus or the search indexer has the file open, so src/files.js
 * writeAtomic() tries it again, removes the file it wrote when it still fails, and names that file with a random part
 * so that two writers do not take each other's. A rename right after a write of its own, in src/ or chat/src/, is such
 * a write done again without those: none is added, and the files that still have some have no more than they have now.
 */
const fs = require('fs');
const path = require('path');

/* The files that still write and rename on their own, and how many times each does. */
const LEFT = new Map([
  ['chat/src/antigravity/handle.js', 1],
  ['chat/src/claude-workplan/index.js', 5],
  ['chat/src/claude-workplan/old-python.js', 1],
  ['chat/src/claude-workplan/pythons.js', 1],
  ['chat/src/host/bookmark-store.js', 1],
  ['chat/src/host/claude-extras.js', 1],
  ['chat/src/host/locks.js', 1],
  ['chat/src/host/logo.js', 1],
  ['chat/src/host/model-file.js', 1],
  ['chat/src/host/reply-file.js', 1],
  ['chat/src/host/retitle.js', 1],
  ['chat/src/host/steward.js', 1],
  ['chat/src/host/tab-record.js', 1],
  ['chat/src/host/window-states.js', 1],
  ['chat/src/opencode/index.js', 3],
  ['chat/src/opencode/session-index.js', 1],
  ['chat/src/workplan/index.js', 4],
  ['src/agent-host/files.js', 1],
  ['src/answers.js', 1],
  ['src/dep-graph-host.js', 1],
  ['src/engines/antigravity/plugin.js', 3],
  ['src/engines/codex/background.js', 2],
  ['src/engines/codex/holders.js', 1],
  ['src/engines/codex/page-info.js', 1],
  ['src/engines/codex/plugin.js', 3],
  ['src/engines/codex/plugin-plans.js', 1],
  ['src/engines/codex/settings.js', 1],
  ['src/engines/codex/skill-list.js', 1],
  ['src/engines/codex/supervisor-choice.js', 1],
  ['src/engines/data-dir.js', 1],
  ['src/node-launcher.js', 1],
  ['src/resources.js', 2],
  ['src/schedules/store.js', 1],
  ['src/session-list.js', 1],
  ['src/switchover/gather.js', 1],
  ['src/switchover/state.js', 1],
]);

/* The lines of `text` with a renameSync call that comes within four lines after a write. */
function ownWrites(text) {
  const lines = text.split('\n');
  const out = [];
  lines.forEach((l, i) => {
    if (!/renameSync\(/.test(l)) return;
    if (lines.slice(Math.max(0, i - 4), i).some((p) => /writeFileSync\(|writeSync\(/.test(p))) out.push(i + 1);
  });
  return out;
}

function jsFiles(dir, root) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...jsFiles(p, root));
    else if (e.isFile() && e.name.endsWith('.js')) out.push(path.relative(root, p).split(path.sep).join('/'));
  }
  return out;
}

module.exports = ({ eq, root }) => {
  eq([ownWrites("fs.writeFileSync(tmp, text);\nfs.renameSync(tmp, file);\n"), ownWrites("writeAtomic(file, text);\nfs.renameSync(a, b);\n")], [[2], []],
    'a rename right after a write of its own is found, and one with no write before it is not');
  const found = new Map();
  for (const f of [...jsFiles(path.join(root, 'src'), root), ...jsFiles(path.join(root, 'chat', 'src'), root)]) {
    if (f === 'src/files.js') continue;
    const n = ownWrites(fs.readFileSync(path.join(root, f), 'utf8')).length;
    if (n) found.set(f, n);
  }
  const more = [...found].filter(([f, n]) => n > (LEFT.get(f) || 0)).map(([f, n]) => `${f}: ${n} (at most ${LEFT.get(f) || 0})`);
  eq(more, [], 'no file in src/ or chat/src/ writes a file and renames it over another on its own beyond those it has now: use src/files.js writeAtomic()');
  eq(found.has('src/agent-host/host-supervisors.js'), false, 'the host\'s list of the temporary conversations supervisors opened is written with writeAtomic()');
};
