// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisor skill each agent ships: before it passes on a user's message or assigns work, the supervisor tells a
 * request from a question or a discussion, answers or shows a plan for the latter, passes a question on as a question,
 * and treats a message it cannot place as discussion; "Who does the work" assigns a task only on a request.
 * Antigravity's copy keeps "Each message from the user" in a reference file.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const plugins = path.join(root, 'chat');
  const copies = {
    claude: [path.join(plugins, 'claude-plugin', 'agent-work-plan', 'skills', 'supervisor', 'SKILL.md')],
    codex: [path.join(plugins, 'codex-plugin', 'agent-work-plan', 'skills', 'supervisor', 'SKILL.md')],
    opencode: [path.join(plugins, 'opencode-plugin', 'skills', 'supervisor', 'SKILL.md')],
    antigravity: [path.join(plugins, 'antigravity-plugin', 'agent-work-plan', 'skills', 'supervisor', 'SKILL.md'),
      path.join(plugins, 'antigravity-plugin', 'agent-work-plan', 'skills', 'supervisor', 'references', 'each-message-from-the-user.md')],
  };
  const flat = (t) => t.replace(/\s+/g, ' ');
  /* The text of the section headed `heading`, up to the next heading of the same level, in any of `files`. */
  const section = (files, heading) => {
    for (const f of files) {
      const t = fs.readFileSync(f, 'utf8');
      const at = t.indexOf(`\n## ${heading}\n`);
      if (at < 0) continue;
      const rest = t.slice(at + 1);
      const end = rest.indexOf('\n## ', 3);
      const body = end < 0 ? rest : rest.slice(0, end);
      if (!/^## [^\n]+\n\nSee \[references\//.test(body)) return flat(body);
    }
    return '';
  };
  const CRITERION = 'Before you pass on any part of the message or assign any work, ask: does the message tell you or a '
    + 'conversation to make a change, or does the user say yes to a plan you showed them? If so, treat it as a request.';
  const order = (text, parts) => parts.map((p) => text.indexOf(p)).every((at, i, all) => at >= 0 && (i === 0 || at > all[i - 1]));

  eq(Object.entries(copies).map(([agent, files]) => {
    const each = section(files, 'Each message from the user');
    const who = section(files, 'Who does the work');
    return [agent,
      order(each, ['- Anything else is for you.', CRITERION, 'Only the lead passes things on.']),
      each.includes('sentences such as "it should ..." or "I want ..." while you and the user talk a design over'),
      each.includes('If the message is for a conversation, pass it on as a question. Ask that conversation to answer without changing anything.'),
      each.includes('Wait until the user says to do the work before you assign it.'),
      each.includes('If you cannot tell, treat the message as discussion and show the user the plan first.'),
      order(each, ['"Is the export button gone from the toolbar?" Find out and answer. Do not assign a fix.',
        '"OK, do it." After you have shown the user a plan, pass the work on.']),
      order(who, ['Assign a task only when the user has asked for it to be done. Use "Each message from the user" to tell a request '
        + 'from a question or discussion.', 'Before you assign a task, pass on a request or propose a plan']),
    ];
  }), ['claude', 'codex', 'opencode', 'antigravity'].map((a) => [a, true, true, true, true, true, true, true]),
  'every agent\'s supervisor skill tells a request from a question or a discussion before it passes anything on or assigns '
    + 'work, after deciding who a message is for; a question goes on as a question, a message it cannot place counts as '
    + 'discussion, and "Who does the work" assigns a task only on a request');
};
