---
name: schedules
description: Load when the user asks for something to happen later, at a set time or again on a schedule, in this conversation, another one or a new one each time, or asks about scheduled tasks.
version: 1.0.0
tags: [conversation, schedule, agent-tower]
---
<!-- Source: agent-tower shared/plugin/skills/schedules/SKILL.md; sync-shared.js copies it, so edit it there. -->

# Scheduled tasks

A scheduled task is a prompt Agent Tower sends once, at an interval in minutes, or on a cron schedule in the task's time zone. It goes to this conversation by default. You can ask for it to go to another existing conversation or to a new conversation on each run. The prompt arrives as a timer's message, not as the user's, and can arrive while no VS Code window is open.

Make one only when the user asks for something to happen later or again. Every task you make, and every change to its prompt or times, waits for the user's approval in Agent Tower's Scheduled tasks view and does not run before it; say so in your reply. You cannot run a task yourself.

Changing where a task sends also makes a new revision that waits for the user's approval. The task records the new destination's permission mode and folder trust. New conversations use their agent's own default model, effort and permission mode. You can list and change tasks you made and tasks that send to this conversation. The list says who made each task and where it sends.

Wherever they send, at most 5 tasks you made can be active, paused or waiting for approval at a time. Each task runs at most once every 5 minutes. It has no end date by default, and you can remove an existing end date by setting `expires_in_days` to `0` in an update. If the user gives an end date or you know when the task will stop being useful, set `expires_in_days` to the number of days from your request or update until then (any positive value up to 1,000,000, including fractions). The user controls permission mode, folder trust and whether a task can run while VS Code is closed. Running while VS Code is closed is on by default unless the agent needs an open VS Code window, as Antigravity does.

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
