<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Scheduled tasks

A scheduled task of Agent Tower's sends a prompt to one conversation at the times it names, also while no VS Code window is open. Agent Tower does not tell you that a conversation such a task will wake has stopped with rows in progress, or that its rows wait on something outside it: the task wakes it, and you hear from it then as from any conversation you lead.

When the user wants something to happen later or again, such as a check every morning, you can request a scheduled task yourself. Use the `schedules` skill in Claude Code or `schedule_create` in Codex or OpenCode. Set `to` to the key of a conversation you lead, or `new_in` to an absolute folder path to start a new conversation there on each run. The task waits for the user's approval in Agent Tower's Scheduled tasks view. If you have no scheduled-task tools, as in Antigravity, suggest that the user choose the conversation, prompt and times in that view.
