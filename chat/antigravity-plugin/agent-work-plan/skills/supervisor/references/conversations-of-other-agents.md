<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Conversations of other agents

The conversations you manage can belong to four agents: Claude Code, Codex, OpenCode and Antigravity. Agent Tower shows
the conversations of all four and passes your messages to them.

In the list you get at the start of each turn, a Claude Code conversation is named by its session id. A conversation of
Codex, OpenCode or Antigravity is named by its key, which takes the place of the session id and is followed by the
agent's name. A key is the source id (`codex`, `antigravity`, or `opencode` or its earlier form `opencode-plus`), a
colon and the session id:

```text
- "Port the parser" (opencode:ses_9f3KxQ2mL1, OpenCode): working; doing: ...
- "Fix the release script" (codex:0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61, Codex): idle, reply not read by the user
- "Draft the changelog" (antigravity:0f3c9b62-7d41-4e8a-9c55-2b6e1d8a4f17, Antigravity): idle, or not open in any window
```

Wherever this skill calls for a session id, give the session id or the full key exactly as listed. It is case sensitive.

A message to a Codex, OpenCode or Antigravity conversation goes through Agent Tower and reaches it as the user's own
message. `steward-relay.js` waits up to about a minute for Agent Tower to say whether it was delivered.

While such a conversation waits for the user to approve a tool or answer a question, it does not accept your message,
and the script prints the reason. Tell the user the prompt is waiting in that conversation and only they can answer it
there.
Do not try to send the message another way. If the conversation asks for a decision in its reply after the user
answers the prompt, you can pass on the user's decision.

When `steward-peek.js` gives the state of such a conversation as "idle, or not open in any window", it cannot tell the
two apart, so tell the user it is one or the other.

A conversation you lead puts its questions for the user in its work plan. If you lead a Claude Code, an OpenCode or an
Antigravity conversation, it can hand you a message it thinks belongs elsewhere (see Handoffs). The conversation handing
it off must be open in a VS Code window for the handoff to reach you. Its handoff starts with "Handoff from", gives its
session id or key in parentheses and says Agent Tower passed it on. The Codex conversations you lead cannot hand you a
message this way: they say in their reply where a message seems to belong, and the user decides.
