// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two folders are compared by the system's real path (src/folders.js realPath(), fs.realpathSync.native): on Windows a
 * folder also has a short name (RUNNER~1), which fs.realpathSync leaves as it is while git, the system and other
 * programs give the long one, so two names of one folder would not match. The calls of fs.realpathSync that remain in
 * src/ and chat/src/ are those below, each for its reason; any other is a comparison that should use the real path.
 */
const fs = require('fs');
const path = require('path');

/* file -> [how many calls, why fs.realpathSync is kept there] */
const KEPT = new Map([
  ['src/session-list.js', [1, 'the project key: its hash is of the first folder as written, and other names would lose what is kept for it']],
  ['src/agent-host/schedule-temps.js', [1, 'the same project key as the session list']],
  ['src/agent-host/profile-lists.js', [1, 'a key kept in the profile lists']],
  ['src/engines/claude/trust.js', [1, 'the folder as Claude Code keys its trust']],
  ['src/engines/claude/checkpoint-diff.js', [1, 'tells a folder reached through a link from the one given, which a long name of a short one is not']],
  ['src/engines/claude/stop.js', [1, 'programs told apart by one name each, both through the same call']],
  ['src/engines/claude/conversation.js', [1, 'a program\'s launch key, both sides through the same call']],
  ['src/engines/codex/index.js', [1, 'a program\'s launch key, both sides through the same call']],
  ['src/engines/codex/holders.js', [1, 'the home folder written as ~, for what is shown']],
  ['src/agent-host/crontab.js', [1, 'crontab entries, which only Linux and macOS have']],
  ['src/switchover/gather.js', [2, 'the folders an earlier extension used, as it named them']],
  ['chat/src/opencode/elsewhere.js', [2, 'the folders as OpenCode keys them']],
  ['chat/src/opencode/index.js', [1, 'the folders as OpenCode keys them']],
  ['chat/src/opencode/saved-data.js', [1, 'the folders as OpenCode keys them']],
  ['chat/src/opencode/session-index.js', [1, 'the folders as OpenCode keys them']],
  ['chat/src/ui/chat-panel.js', [2, 'both names of the folder handed to the page, which links either where a program prints it']],
  ['chat/src/workplan/index.js', [1, 'both names of a plans folder, either of which a plan path may use']],
  ['src/scheduled-tasks/window.js', [1, 'this window\'s folders offered for a new task as the window names them, which its conversations and project go by']],
]);

function jsFiles(dir, root) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...jsFiles(p, root));
    else if (e.isFile() && e.name.endsWith('.js')) out.push(path.relative(root, p).split(path.sep).join('/'));
  }
  return out;
}
/* The calls of fs.realpathSync in `text`, not of fs.realpathSync.native. */
const callsIn = (text) => (text.match(/realpathSync\(/g) || []).length;

module.exports = ({ eq, root }) => {
  eq([callsIn('fs.realpathSync(p); fs.realpathSync.native(q);'), callsIn('fs.realpathSync.native(q)')], [1, 0], 'a call of fs.realpathSync is counted, one of fs.realpathSync.native is not');
  const found = new Map();
  for (const f of [...jsFiles(path.join(root, 'src'), root), ...jsFiles(path.join(root, 'chat', 'src'), root)]) {
    const n = callsIn(fs.readFileSync(path.join(root, f), 'utf8'));
    if (n) found.set(f, n);
  }
  const more = [...found].filter(([f, n]) => n > ((KEPT.get(f) || [0])[0])).map(([f, n]) => `${f}: ${n} (at most ${(KEPT.get(f) || [0])[0]})`);
  eq(more, [], 'no file in src/ or chat/src/ calls fs.realpathSync but for those kept for their reason: compare folders with src/folders.js realPath()');
  eq(['src/resources.js', 'src/supervisors/window.js', 'src/agent-host/host-supervisors.js', 'src/agent-host/main.js',
    'src/engines/codex/plugin-strays.js', 'chat/src/host/claude-extras.js'].filter((f) => found.has(f)), [],
  'the comparisons of folders from two places (registered resources, the window to open in, the trusted folders, the host\'s own folder, '
    + 'Codex\'s home, a project\'s output styles) use the real path the system gives');
};
