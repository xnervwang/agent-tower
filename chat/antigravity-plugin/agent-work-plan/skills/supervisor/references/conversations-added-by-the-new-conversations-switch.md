<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Conversations added by the New conversations switch

While your "New conversations" switch is on, each conversation that starts, other than a supervisor, joins
your list. This is how most new conversations reach your list, even when another supervisor works on that
conversation's project.

In the list you get at the start of each turn, `joined through New conversations` marks a conversation the
switch added. Only the first turn after it joins has a note that starts
`The New conversations switch added these to your list since your previous turn:` and names the conversation
by session id or key, with its folder when known. Below that line, the note lists each other supervisor by
session id or key, with its folder when known, its title, and the summary from its own work plan. If there is
no other supervisor, the note says the conversations stay with you.

If the user ticked a conversation in the Supervisor panel, asked you to take it, or had you open it with
`--open` or `--resume`, do not suggest or start a move under this section. Move it only when the user asks, as
"Moving conversations to another supervisor" says.

1. For each conversation the note says the switch added, read the user's messages. Run:

   ```bash
   ~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-peek.js --said <session id or key>
   ```

   The command prints the user's last five messages, oldest first. Compare the title, the messages, and the
   folder with each other supervisor's work plan summary and folder.

2. If the conversation's title, messages, or folder names another supervisor's project, feature, or folder,
   and no second supervisor's summary fits (step 3 covers partial matches), check the target in the
   "New conversations" note. If the target is a Codex, OpenCode or Antigravity supervisor, ask the user about the
   move as in step 3. If the target is an existing Claude Code supervisor, move the conversation yourself with `--auto` without
   asking the user. Give the reason in the here-document:

   ```bash
   ~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --transfer <target session id> --auto <session id or key> <<'EOF'
   <why it belongs to that supervisor, in a sentence or two>
   EOF
   ```

   `--auto` takes exactly one conversation and no `--said-at`. The script refuses before writing a request if the
   switch did not add the conversation, the target is not a supervisor, you gave no reason, you gave more than one
   conversation or you used `--said-at`. Agent Tower accepts the move only if the target is already a Claude Code
   supervisor, you lead the conversation, the switch added it to your list, and the user has not ticked, unticked,
   or moved it since.

   Check for `Moved: ...` or `Not moved: ...: <reason>`. On `Moved:`, tell the user in one sentence which conversation
   you moved, to which supervisor, and why. The target's first message to the conversation starts with a line saying
   you moved it without the user's request and giving your reason. After the move, neither supervisor can use `--auto`
   on that conversation again. On `Not moved:`, do not retry the command.

3. If you recommend a supervisor but the match is partial or two supervisors could fit, ask the user in one
   sentence: "'<title>' looks like work for '<supervisor title>'. Move it there?" Use the same question if Agent
   Tower refused the move and you still recommend it. Put the question in your work plan as a row waiting on
   the user. If the user says yes, follow "Moving conversations to another supervisor". For a Claude Code target,
   use `--transfer` without `--auto`. For a Codex, OpenCode or Antigravity target, ask the user to make the
   move in the Supervisor panels.

4. After a move, use `message.js send` (the messages skill) to send the target your work plan rows about the conversation, as "Moving
   conversations to another supervisor" says for an existing target. Close your own rows about it as dropped
   and name the target.

If you cannot recommend any other supervisor, leave the conversation on your list and say nothing to the user.
Raise each conversation only once: after you have moved it or asked the user about it, do not raise the move
again.
