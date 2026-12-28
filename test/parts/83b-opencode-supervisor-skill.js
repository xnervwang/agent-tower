// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What OpenCode's supervisor skill (shared/plugin/opencode/supervisor-skill.txt, chat/opencode-plugin/skills/supervisor)
 * says carries its requests out: with agentTower.chat.runInBackground on and every conversation Agent Tower's own, the
 * background process, also with every window closed, which the conversation host does (98d-agent-host-supervisors);
 * otherwise the window that shows it. It opens, resumes, closes, archives and moves conversations to another supervisor
 * with its own supervise_* tools (64zy-supervisor-any-agent), and no longer says that only a Claude Code or an
 * Antigravity supervisor can.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const flat = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\s+/g, ' ');
  for (const f of ['shared/plugin/opencode/supervisor-skill.txt', 'chat/opencode-plugin/skills/supervisor/SKILL.md']) {
    const s = flat(f);
    eq([s.includes('Agent Tower\'s background process carries out these requests, also with every VS Code window closed'),
      s.includes('`supervise_open` starts a new conversation of any agent, `supervise_resume` opens one that no window shows, `supervise_close` closes a conversation\'s tab, `supervise_archive` archives conversations, `supervise_transfer` moves conversations to another supervisor'),
      s.includes('Agent Tower hands the message to the conversation, in its background process or in the VS Code window that shows it'),
      s.includes('so these four need this conversation open'), s.includes('Only a Claude Code or an Antigravity supervisor can')], [true, true, true, false, false],
    `${f}: the background process carries the requests out with no window, and this supervisor opens, resumes, closes, archives and moves conversations with its own tools`);
  }
};
