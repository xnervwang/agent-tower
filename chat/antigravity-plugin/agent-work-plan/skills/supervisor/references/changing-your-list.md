<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Changing your list

When the user asks you in this conversation to change your list, run one of these:

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --take <session id, key or exact title>
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --drop <session id, key or exact title>
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --all on
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --new on
```

`--take` ticks a conversation for you in the Supervisor panel. `--drop` unticks one. Use `--all on` or `--all off` for
"All, including new ones", and `--new on` or `--new off` for "New conversations". While "New conversations" is on, you
manage every conversation that starts after it was turned on, except supervisors. A key is how the list names a
conversation of another agent (see "Conversations of other agents"). Give a title exactly as it is.

You must be a supervisor to take or open a conversation. Agent Tower removes you as a supervisor when your list is empty
and both All and New conversations are off, for example after you drop your last conversation. Your list then stops
arriving. If you are not a supervisor, ask the user to tick a conversation for you in the Supervisor panel first.

Once your list has 100 active conversations, no conversation can join it: Agent Tower refuses to take a conversation for
you, to open one, and to resume one that is not on your list, since a conversation you open or resume is ticked for you.
The ones that are not active do not count. A conversation already on your list stays there when it becomes active again,
so the active count can exceed 100 for a while. Tell the user the reason Agent Tower gives: they can untick a
conversation in the Supervisor panel, or wait until one is no longer active. A list holds 1000 conversations at most;
past that, Agent Tower unticks the inactive one idle longest to make room.

If you take a conversation that already has a lead, you become an observer. When you drop a conversation you lead,
another supervisor that manages it becomes its lead: one that is open, if any, otherwise one that was open in the past
10 minutes. If there is no such supervisor, it has no lead.

You cannot take a supervisor. If several conversations have the same title, `--take` and `--drop` refuse the title and
print each conversation's key and folder, with `folder not known` for a missing folder. Use the key of the one the user
means, and ask the user if you cannot tell which. While All is on, the script refuses `--drop`. Turn All off first only
if the user wants that.

Agent Tower makes these changes only when the user has just written in this conversation: the user's latest
message here must be less than 30 minutes old. Otherwise nothing changes and the script prints the reason.

Say in one line what changed or why it did not. If the script refused because of the user's latest message, add that
the user can tick or untick conversations in the Supervisor panel.
