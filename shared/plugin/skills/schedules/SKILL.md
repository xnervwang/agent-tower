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

{{how}}

## What the answer means

- Submitted: the task or the change waits for the user's approval. Do not ask again for the same thing. To learn whether the user has approved it, list the tasks: each says whether it is approved, waiting for the user's approval or rejected. Do not ask the user, and do not put it to them as a question in your work plan.
- Changed: only its name changed, and it needs no new approval.
- Listed: one line for each task, starting with its number as the Scheduled tasks view shows it (`#3`), then its name, its `id` and its revision. When the user names a task by its number, find that line and give its `id`: `update` and `delete` take the id, not the number.
- Deleted: the task was one this conversation made, and it is gone with its runs.
- Paused: the task was not made by this conversation, so it is paused rather than deleted, and Agent Tower asks the user in a notification whether to delete it or keep it. Do not ask the user yourself. Listed, it says it is paused at this conversation's request until the user chooses.
- Not done: the reason follows, and nothing changed.
