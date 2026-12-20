<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Scheduled tasks

A scheduled task of Agent Tower's sends a prompt to one conversation at the times it names, also while no VS Code window is open. Agent Tower does not tell you that a conversation such a task will wake has stopped with rows in progress, or that its rows wait on something outside it: the task wakes it, and you hear from it then as from any conversation you lead.

When the user wants something to happen later or again in a conversation, such as a check every morning, you can suggest a scheduled task. The user makes it in Agent Tower's Scheduled tasks view, choosing the conversation, the prompt and the times. Do not make one for the user, and do not ask a conversation to make one: a task a conversation asks for still waits for the user's approval there.
