---
name: schedules
description: Load when the user asks for something to happen in this conversation later, at a set time or again on a schedule, or asks about its scheduled tasks.
version: 1.0.0
tags: [conversation, schedule, agent-tower]
---
<!-- Source: agent-tower shared/plugin/skills/schedules/SKILL.md; sync-shared.js copies it, so edit it there. -->

# Scheduled tasks for this conversation

A scheduled task is a prompt Agent Tower sends to this conversation at the times the task names: once, every so many minutes, or by a cron line, in a time zone. It arrives as a timer's message, not as the user's, also while no VS Code window is open.

Make one only when the user asks for something to happen later or again. Every task you make, and every change to its prompt or times, waits for the user's approval in Agent Tower's Scheduled tasks view and does not run before it; say so in your reply. You cannot run a task yourself.

A task you make sends only to this conversation. It runs at most every 5 minutes, ends after 7 days unless you give `expires_in_days` (at most 30), and this conversation has at most 5 that may still run. The permission mode, the folder's trust and whether it runs while VS Code is closed are the user's to set.

Write the prompt so that it makes sense on its own when it arrives: what to do, where, and what to report.

## How

Run `hooks/schedule-task.js` from the plugin folder two levels above the base directory this skill was loaded from, started as the row command in the injected work plan block starts Node, with everything in front of the path of `plan-row.js` there in place of `node` below. Give the parameters as one JSON object in a here-document with a quoted delimiter, on the script's own line: Agent Tower's background process reads this command back from the conversation to confirm the request, and refuses one it cannot read.

```sh
node <plugin folder>/hooks/schedule-task.js create <<'EOF'
{"name": "Build check", "prompt": "Check whether the nightly build passed and report the failures.", "cron": "0 9 * * 1-5"}
EOF
node <plugin folder>/hooks/schedule-task.js list
node <plugin folder>/hooks/schedule-task.js update <<'EOF'
{"id": "<task id>", "revision": 1, "every_minutes": 60}
EOF
node <plugin folder>/hooks/schedule-task.js delete <<'EOF'
{"id": "<task id>"}
EOF
```

`create` takes `name`, `prompt` and one of `every_minutes` (at least 5), `cron` (five fields) and `at` (`YYYY-MM-DDTHH:MM`), and may take `tz` (an IANA zone; the user's when left out), `catch_up` (whether a time missed while the machine was off runs once later; true when left out), `expires_in_days` and `max_run_minutes` (1 to 1440; 120 when left out). `update` takes `id`, may take the `revision` that `list` gave, and changes only what it gives. `delete` takes `id`: a task this conversation made is removed; any other is paused, and Agent Tower asks the user whether to delete it.

When using Claude Code's PowerShell tool, put the JSON object in a single-quoted here-string and pipe it to `schedule-task.js`; PowerShell has no here-documents. Open the here-string with `@'` and start the closing `'@` in column 1. Run `list` without piping anything to it. Keep the first line to set `$OutputEncoding` to UTF-8 because Windows PowerShell 5.1 pipes text to programs as ASCII by default and loses non-ASCII characters in the JSON, including those in a task's name or prompt. In PowerShell, when those words start with `$env:ELECTRON_RUN_AS_NODE='1';`, put that statement first, on a line of its own.

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new($false)
@'
{"name": "Build check", "prompt": "Check whether the nightly build passed and report the failures.", "cron": "0 9 * * 1-5"}
'@ | node "<plugin folder>\hooks\schedule-task.js" create
node "<plugin folder>\hooks\schedule-task.js" list
@'
{"id": "<task id>", "revision": 1, "every_minutes": 60}
'@ | node "<plugin folder>\hooks\schedule-task.js" update
@'
{"id": "<task id>"}
'@ | node "<plugin folder>\hooks\schedule-task.js" delete
```

## What the answer means

- Submitted: the task or the change waits for the user's approval. Do not ask again for the same thing. To learn whether the user has approved it, list the tasks: each says whether it is approved, waiting for the user's approval or rejected. Do not ask the user, and do not put it to them as a question in your work plan.
- Changed: only its name changed, and it needs no new approval.
- Listed: one line for each task, starting with its number as the Scheduled tasks view shows it (`#3`), then its name, its `id` and its revision. When the user names a task by its number, find that line and give its `id`: `update` and `delete` take the id, not the number.
- Deleted: the task was one this conversation made, and it is gone with its runs.
- Paused: the task was not made by this conversation, so it is paused rather than deleted, and Agent Tower asks the user in a notification whether to delete it or keep it. Do not ask the user yourself. Listed, it says it is paused at this conversation's request until the user chooses.
- Not done: the reason follows, and nothing changed.
