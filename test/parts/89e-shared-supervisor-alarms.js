// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisor skill's alarms: for one result a command can check, a background command that exits when it is in
 * instead of an alarm; one every 15 to 30 minutes while a plan row waits on something no command checks, deleted once
 * none does; never two at once, and a prompt that says it is an alarm. Nothing about an alarm while the user is away:
 * the notices wake the supervisor then too. A recurring alarm that expires while such a row is open is set again, in
 * Claude Code's fill and in Codex's and OpenCode's.
 */
const fs = require('fs');
const path = require('path');

/* Words of the alarm the user's leaving used to start, which no agent's fill has. */
const AWAY = ['leaving or going to sleep', 'every 5 minutes', '5-minute', 'check the conversations you lead at regular intervals', 'user leaves',
  'when the user tells you to stop'];

module.exports = async ({ eq, root }) => {
  /* An agent's supervisor skill, rendered by sync-shared.js from the template and that agent's fill. */
  const plugin = path.join(root, 'shared', 'plugin');
  const rendered = (agent) => require(path.join(root, 'shared', 'build', 'sync-shared.js')).render(
    fs.readFileSync(path.join(plugin, 'skills', 'supervisor', 'SKILL.md'), 'utf8'), fs.readFileSync(path.join(plugin, agent, 'supervisor-skill.txt'), 'utf8'));
  /* The section's words with each run of spaces and line breaks as one space, as the file wraps its lines. */
  const section = (skill) => ((skill.split(/^## Alarms$/m)[1] || '').split(/^## /m)[0]).replace(/\s+/g, ' ');
  const away = (text) => AWAY.filter((x) => text.includes(x));
  const alarms = section(rendered('claude'));
  const want = ['Notices normally wake you', 'waiting on `build` or `other`', 'one definite result that a command can check',
    'do not use an alarm', '`run_in_background`', 'exits as soon as the result is in', 'Claude Code wakes you', 'time limit',
    'only when you cannot write a command', 'empty tool calls', 'every 15 to 30 minutes', 'When the last one closes',
    '`CronDelete`', 'its last run', 'create the alarm again', 'Keep one alarm at a time',
    '`CronList`', '`CronCreate`', 'not a message from the user', 'you need no alarm of your own to watch the conversations you lead'];
  eq([!!alarms.trim(), want.filter((x) => !alarms.includes(x)), away(alarms)], [true, [], []],
    'the supervisor skill has an Alarms section: a background command for one awaited result, an alarm every 15 to 30 minutes '
      + 'for rows on build or other that no command checks, when to delete it, one alarm at a time, a prompt that says it is not '
      + 'the user, and no alarm while the user is away');

  const wakeups = section(rendered('codex'));
  const codex = ['`set_wakeup`', '`clear_wakeup`', 'expires seven days after it was set', 'every 15 to 30 minutes', 'When the last one closes',
    'set it again before then'];
  eq([!!wakeups.trim(), codex.filter((x) => !wakeups.includes(x)), away(wakeups)], [true, [], []],
    "Codex's fill keeps a wake-up only for rows no command checks, sets it again before the seven days are up, and has none for the user's absence");

  /* OpenCode's supervisor has the same wake-up as Codex's (chat/src/host/wakeups.js), while its tools are there. */
  const openCode = section(rendered('opencode'));
  const oc = ['`set_wakeup`', '`clear_wakeup`', 'expires seven days after it was set', 'every 15 to 30 minutes', 'set it again before then',
    '`agentTower.chat.opencode.wakeUps`', '`agentTower.chat.opencode.detachedEndNotices`', 'without them nothing wakes you on a schedule'];
  eq([!!openCode.trim(), oc.filter((x) => !openCode.includes(x)), away(openCode), openCode.includes('Nothing wakes you on a schedule. Rows')], [true, [], [], false],
    "OpenCode's fill gives a supervisor the wake-up tools and the detached-command notices, and says what wakes it while they are off");

  const timers = section(rendered('antigravity'));
  const ag = ['`schedule`', 'every 15 to 30 minutes', '`manage_task`', 'Keep one timer at a time', 'not a message from the user'];
  eq([!!timers.trim(), ag.filter((x) => !timers.includes(x)), away(timers)], [true, [], []],
    "Antigravity's fill keeps a timer only for rows no command checks, one at a time, and has none for the user's absence");
};
