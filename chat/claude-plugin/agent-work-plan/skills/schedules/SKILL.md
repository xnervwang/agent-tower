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

Run `hooks/schedule-task.py` from the plugin folder two levels above the base directory this skill was loaded from, with the Python interpreter from the row command in the injected work plan block. Give the parameters as one JSON object in a here-document with a quoted delimiter, on the script's own line: Agent Tower's background process reads this command back from the conversation to confirm the request, and refuses one it cannot read.

```sh
python3 <plugin folder>/hooks/schedule-task.py create <<'EOF'
{"name": "Build check", "prompt": "Check whether the nightly build passed and report the failures.", "cron": "0 9 * * 1-5"}
EOF
python3 <plugin folder>/hooks/schedule-task.py list
python3 <plugin folder>/hooks/schedule-task.py update <<'EOF'
{"id": "<task id>", "revision": 1, "every_minutes": 60}
EOF
python3 <plugin folder>/hooks/schedule-task.py delete <<'EOF'
{"id": "<task id>"}
EOF
```

`create` takes `name`, `prompt` and one of `every_minutes` (at least 5), `cron` (five fields) and `at` (`YYYY-MM-DDTHH:MM`), and may take `tz` (an IANA zone; the user's when left out), `catch_up` (whether a time missed while the machine was off runs once later; true when left out), `expires_in_days` and `max_run_minutes` (1 to 1440; 120 when left out). `update` takes `id`, may take the `revision` that `list` gave, and changes only what it gives. `delete` takes `id` and stops the task.

When using Claude Code's PowerShell tool, put the JSON object in a single-quoted here-string and pipe it to `schedule-task.py`; PowerShell has no here-documents. Open the here-string with `@'` and start the closing `'@` in column 1. Run `list` without piping anything to it. Keep the first line to set `$OutputEncoding` to UTF-8 because Windows PowerShell 5.1 pipes text to programs as ASCII by default and loses non-ASCII characters in the JSON, including those in a task's name or prompt.

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new($false)
@'
{"name": "Build check", "prompt": "Check whether the nightly build passed and report the failures.", "cron": "0 9 * * 1-5"}
'@ | python3 "<plugin folder>\hooks\schedule-task.py" create
python3 "<plugin folder>\hooks\schedule-task.py" list
@'
{"id": "<task id>", "revision": 1, "every_minutes": 60}
'@ | python3 "<plugin folder>\hooks\schedule-task.py" update
@'
{"id": "<task id>"}
'@ | python3 "<plugin folder>\hooks\schedule-task.py" delete
```

## What the answer means

- Submitted: the task or the change waits for the user's approval. Do not ask again for the same thing.
- Changed: only its name changed, and it needs no new approval.
- Stopped: the task is paused and kept; the user can resume or delete it.
- Not done: the reason follows, and nothing changed.
