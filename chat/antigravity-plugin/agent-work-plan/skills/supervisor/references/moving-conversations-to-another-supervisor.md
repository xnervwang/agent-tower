<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Moving conversations to another supervisor

When the user asks you here to move conversations to a Claude Code conversation, handle the move yourself. Run
`steward-relay.js --transfer` yourself. Agent Tower refuses the command if a subagent ran it. For a Claude Code target,
the user does not need to type in the target conversation or tick anything in the Supervisor panel.

Agent Tower refuses a move to a Codex, OpenCode or Antigravity conversation. If the target is a Codex, OpenCode or
Antigravity supervisor, ask the user to untick the conversations in your Supervisor panel and tick them in the target's
Supervisor panel.

1. Find any rows in your work plan whose titles name a conversation being moved. Collect each row's title, state and
   note.

2. If the user wants a new supervisor, open a Claude Code conversation in the project folder they named with `--open
   <folder> --agent claude`. Give it the conversation titles and session IDs, the work plan rows and the user's
   instructions in its first message. Moving the conversations to it makes it a supervisor.

3. Move up to 100 conversations per command. Give the target's session ID first,
   followed by the IDs or keys of the conversations to move. At the start of each turn, you get a list of the
   conversations you manage: `- "<title>" (<session id>): lead; ...`. Hover over any conversation's row in Agent
   Tower's session list to see `Session ID: <session id>`.

   ```bash
   ~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --transfer <session id> <session id or key> [<session id or key> ...]
   ```

   You can also give one ID or key per line in a here-document. Add `--said-at` only if the user typed something else
   in this conversation after asking for the move. Use the time printed for the request by
   `steward-peek.js --said antigravity:$ANTIGRAVITY_CONVERSATION_ID`, such as `2026-01-15 09:30:00 UTC`.

   ```bash
   ~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --transfer <session id> --said-at "<time>" <<'EOF'
   <session id or key>
   <session id or key>
   EOF
   ```

   Agent Tower carries out the request only if the user typed it here no more than 30 minutes before the command.
   Without `--said-at`, it uses the latest message the user typed in this conversation. Notices, handoffs, messages
   from other sessions and messages Agent Tower typed in from other conversations do not count as messages the user
   typed. If Agent Tower typed the latest user message here from its Answer view, it refuses the move.

   Agent Tower moves conversations on your list that you lead or that have no lead. It skips the target itself, any
   supervisor, any conversation off your list and any conversation being handed over to another supervisor. If another
   supervisor leads a conversation, the script names that supervisor and skips the conversation. It skips a
   conversation while the target's list has 100 active conversations. When the target's list holds 1000, Agent Tower
   unticks the inactive conversations idle longest on it to make room and says which it unticked, and skips a
   conversation when none there is inactive.

   Check the output: the script prints `The user's message that asked for it: <time> UTC, "<text>"`, then `Moved: ...`
   or `Not moved: ...: <reason>` for each conversation. The final line says the target leads the moved conversations
   and Agent Tower sent it one notice listing them. The script exits 0 only if all were moved.

   Moved conversations leave your list. Agent Tower ticks them for the target in the Supervisor panel and makes the
   target their lead. Only the lead acts on a conversation; its other supervisors observe it. If the target was not a
   supervisor, it becomes one and leaves every list it was on. With "All, including new ones" on, the moved
   conversations stay off your list until the user turns the switch off and on again or you take one back with
   `--take`. "New conversations" does not add them back either.

   The target's first message to each moved conversation starts with a line saying you handed it over at the user's
   request.

4. After the move, use `message.js send` (the messages skill) to send the target the work plan rows for the
   conversations that moved. A supervisor is never on another supervisor's list, and `steward-relay.js` sends messages
   only to conversations you manage. Close your rows for the moved conversations as dropped and name the receiving
   supervisor in each note.

5. In one or two lines, tell the user who took over and list the conversations that moved. Name any that did not move
   and give the reason for each.
