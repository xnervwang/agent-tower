<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Reading a conversation

`steward-peek.js` with a conversation's session id or key prints the conversation's state, the brief it keeps of
itself (its summary and status), its open plan rows with the questions it is waiting on the user for, and the text of
its latest reply without tool calls or command output. With `--said` before the session id or key, it prints the
user's latest messages in that conversation instead, oldest first, each with its time:

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-peek.js <session id or key>
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-peek.js --said <session id or key>
```

Read with it rather than opening transcripts yourself. Keep what you learn in your answer, not in your plan: the
conversation's own plan is where its work is recorded, and a copy in yours would go stale.

You can print the list you get at the start of each turn as it stands now. The command records nothing, so the list at
the start of your next turn still shows what changed since this turn's list. Run `steward.js` with `--key` set to this
conversation's key and `--list`:

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward.js --key "antigravity:$ANTIGRAVITY_CONVERSATION_ID" --list
```
