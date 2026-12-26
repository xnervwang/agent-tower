// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisor skill on what Agent Tower reports: no queue for a message, and the notices for a message whose delivery
 * is unclear, a conversation that has stopped with rows in progress,
 * a turn the user started by typing in a conversation directly, a conversation idle while a row waits on something
 * outside it that nothing watches, and a conversation working a long time in one turn with no change to its plan.
 * Closed top-level rows come on the batch schedule; withdrawn questions only with another notice.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  /* Claude Code's supervisor skill, rendered by sync-shared.js from the template and Claude Code's fill. */
  const plugin = path.join(root, 'shared', 'plugin');
  const skill = require(path.join(root, 'shared', 'build', 'sync-shared.js')).render(
    fs.readFileSync(path.join(plugin, 'skills', 'supervisor', 'SKILL.md'), 'utf8'), fs.readFileSync(path.join(plugin, 'claude', 'supervisor-skill.txt'), 'utf8'));
  /* The file wraps its lines. */
  const flat = (s) => s.replace(/\s+/g, ' ');
  const step7 = flat((/^7\. Tell the user in one line what you sent[\s\S]*?(?=^8\. )/m.exec(skill) || [''])[0]);
  const notices = flat((skill.split(/^## Notices$/m)[1] || '').split(/^## /m)[0]);
  eq([['"Queued, not sent yet:"', 'exits 0', 'Do not send it again by any means', 'When a newer message replaces it',
    '"This message replaces your earlier one, which the panel had not taken yet"', 'after 30 minutes, you get a notice']
    .filter((x) => step7.includes(x)).concat(['the message you sent" and says the message "was not sent"', 'Send it again if it still applies']
    .filter((x) => notices.includes(x))),
  ['`Unclear whether it was sent:`', 'Follow step 7 under "Each message from the user"',
    '"has been stopped for <N> minutes"', 'once per stop', 'Do not change its plan, close its rows, or restart or close the conversation',
    '"Its plan says:"', '"Its reply began:"', 'notice per message you send a conversation with', 'unless the user typed there after your message',
    'a row of your own plan that names the conversation brings no notice', 'only once the conversation has gone 5 minutes without starting a turn',
    '"Of that work, its"', 'Closed top-level rows come this way too', "Withdrawn questions don't bring a notice of their own",
    'waits until 10 minutes after the last notice that reached you', 'you hear about it at once (at most one notice a minute)',
    'You see those rows in a notice on the schedule above',
    '"has been working for <N> minutes in one turn, since <HH:MM> UTC, and its plan has not changed since <HH:MM> UTC"',
    'once the turn has worked 30 minutes with the plan\'s rows, their states and its status as they were', '"is still working in the same turn"',
    '"This is the last notice about this turn."', 'A change of the plan starts the count again', 'the notices stop when the turn ends',
    'If it is stuck, send it one message', 'do not set your own alarm to watch a long turn'].filter((x) => !notices.includes(x)),
  ['"has been idle for <N> minutes', 'only to you as the conversation\'s lead', 'If the row waits for a person to act',
    'send nothing, do not tell the user and reply `[[quiet]]`', 'ask it to start one background command that exits when the event happens',
    'ask it to check once now', '"is still idle"', '"This is the last notice about this row."', 'do not set your own alarm or check on a schedule',
    '"Supervisor notice from Agent Tower, not a message from the user"', '`opencode:<session id>`', 'lists only background commands and subagents', 'Agent Tower cannot see detached commands or those runs there',
    '`codex exec run` for Codex or `opencode run` for OpenCode', 'If no chat page in a VS Code window shows the conversation, whichever agent it is']
    .filter((x) => !notices.includes(x))],
  [[], [], []],
  'the supervisor skill says nothing of a queued message, and covers the notices about a message, a conversation stopped with rows in progress, the first '
    + 'turn after a message, background work no turn looked at, a conversation idle while a row waits on something nothing watches, closed rows on the '
    + 'batch schedule, and a long turn with no change to the plan');
  /* Every agent's skill says when closed rows come and has the long-turn notice. */
  const flatOf = (agent) => flat((require(path.join(root, 'shared', 'build', 'sync-shared.js')).render(
    fs.readFileSync(path.join(plugin, 'skills', 'supervisor', 'SKILL.md'), 'utf8'), fs.readFileSync(path.join(plugin, agent, 'supervisor-skill.txt'), 'utf8'))
    .split(/^## Notices$/m)[1] || '').split(/^## /m)[0]);
  const agents = ['claude', 'codex', 'opencode', 'antigravity'];
  eq(agents.map((a) => [a, flatOf(a).includes('in the next notice you get for another reason'), flatOf(a).includes('"This is the last notice about this turn."')]),
  agents.map((a) => [a, false, true]), 'no agent\'s skill says closed rows wait for a notice sent for another reason, and every one has the long-turn notice');
};
