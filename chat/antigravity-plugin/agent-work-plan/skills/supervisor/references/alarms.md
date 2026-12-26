<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Alarms

Notices normally wake you (see Notices).

In Auto mode, or when the channel's `args` in `agentTower.chat.antigravity.channels` include `--sandbox`, agy runs
commands in its terminal sandbox. The scripts cannot write their request there. If the script prints `Not done: the
request could not be written (<reason>).` followed by `agy runs commands in its terminal sandbox (with --sandbox in the
channel's args in agentTower.chat.antigravity.channels, or in Auto mode), which does not let them write here: run this
command again outside the sandbox, or take --sandbox out of the channel's args and try again.`, follow that instruction.

Agent Tower also tells you when a conversation you lead has stopped with rows in progress or has worked a long time in
one turn with no change to its plan, so you need no alarm of your own to watch the conversations you lead, also while
the user is away.

Rows of your own plan that wait on `build` or `other` get no notice: they wait for a test or release workflow on GitHub,
a point in time, or a long task elsewhere.

### Waiting with a detached command

If such a row waits on one definite result that a command can check, such as a single GitHub test run or release
workflow finishing, start one command detached, with `nohup` or `setsid`, that checks in a loop and exits as soon as
the result is in. Give the loop a time limit, such as 30 minutes, and start it again if it ends before the result is
in.

Agent Tower sends a notice when a detached command stops only to Claude Code, Codex and OpenCode conversations. Your
detached command does not wake you when it stops. On your next turn, check whether it has stopped and whether the result
is in. If nothing else will give you that turn, use a timer (below).

### Timers

Use `schedule` with `DurationSeconds` for a one-shot timer or `CronExpression` for a recurring timer. Give
`CronExpression` a standard 5-field cron expression, such as `*/15 * * * *`. Use `MaxIterations` to limit the number of
times a recurring timer fires. The call returns at once and the timer runs in the background. End your turn to wait for
it.

Use a timer only when nothing that wakes you can check what one of your `build` or `other` rows waits for. Each time
the timer fires, it sends your `Prompt` to this conversation and starts a whole turn. In `Prompt`, say that this is a
timer, not a message from the user, and state what to check. If you have nothing to do, reply only `-`.

While such a row is open, keep a recurring timer every 15 to 30 minutes. When it fires, check each of those rows and
move it forward if you can. When the last one closes, stop the timer with `manage_task`.

Keep one timer at a time. Before you set one, check the running timers with `manage_task` and `Action` set to `list`.
