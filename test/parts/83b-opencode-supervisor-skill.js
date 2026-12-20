// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What OpenCode's supervisor skill (shared/plugin/opencode/supervisor-skill.txt, chat/opencode-plugin/skills/supervisor)
 * says carries its requests out: with agentTower.chat.runInBackground on and every conversation Agent Tower's own, the
 * background process, also with every window closed, which the conversation host does (98d-agent-host-supervisors);
 * otherwise the window that shows it. A Claude Code or an Antigravity supervisor can move conversations to another
 * supervisor (64l-supervisor-transfer, 64vc-supervisor-antigravity-scope), and the skill lists that among what only such
 * a supervisor does.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const flat = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\s+/g, ' ');
  for (const f of ['shared/plugin/opencode/supervisor-skill.txt', 'chat/opencode-plugin/skills/supervisor/SKILL.md']) {
    const s = flat(f);
    eq([s.includes('Agent Tower\'s background process carries out these requests, also with every VS Code window closed'),
      s.includes('Only a Claude Code or an Antigravity supervisor can open a new conversation, resume a conversation that is not running, close a conversation\'s tab, archive conversations, move conversations to another supervisor'),
      s.includes('Agent Tower hands the message to the conversation, in its background process or in the VS Code window that shows it'),
      s.includes('so these four need this conversation open')], [true, true, true, false],
    `${f}: the background process carries the requests out with no window, and a Claude Code or an Antigravity supervisor can move conversations`);
  }
};
