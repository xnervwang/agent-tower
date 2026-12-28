<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Leading and observing

While you observe a conversation, read it and report on it as "Reading a conversation" and "Reporting to the user" say,
and do nothing else to it. When the user asks you to act on it, or the script refuses with `... is led by ...; you
observe it` or `... has no lead supervisor now`, the user may have meant another supervisor's window. Ask before you
take the conversation over:

1. Run, with the conversation's session id or key:

   ```bash
   ~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --take-lead <session id or key> --ask
   ```

   Agent Tower notes that you asked and gives you a question for the user, which the script prints.
2. End your turn by asking the user that question word for word. Do nothing else to the conversation in this turn.
3. Only a clear yes in the user's next message counts: "yes", "take it over", "go ahead". If the answer is no, unclear,
   or about something else, leave the conversation with its lead and say in one line that you are not taking it over.
   Return to the take-over question only if the user later asks you to act on that conversation again.
4. After a clear yes, run the same command without `--ask`. Agent Tower checks that the user wrote in this
   conversation after the question and within 30 minutes of it, and that the lead has not changed since. If the
   script says to ask the user again, start over at step 1.
5. The script says one of these:
   - `Agreed: ... is asked to hand ... over to you`: the lead is open in a window and now hands the conversation over.
     Send the conversation nothing until you get the notice that you lead it. The notice arrives within 10 minutes,
     whether or not the lead hands it over.
   - `You lead ... now`: the lead was not open in any window. A notice asks you to introduce yourself: pass on a short
     first message saying that you are its lead supervisor now. Agent Tower puts a first line before it naming you
     and the supervisor before you.
   - `... is being handed over from ... to ...`: another supervisor is taking it over. Tell the user in one line.

   Continue with the user's request after you receive the notice that you lead the conversation or, in the
   `You lead ... now` case, after you send your introduction.

Only one supervisor leads a conversation at a time, and the only way to lead one you observe is this question and the
user's yes. Do not ask another supervisor, or the conversation, to act for you.

Use the relay to pass the user's words to a conversation you lead. For any other conversation, the relay refuses with
`that conversation is not one this supervisor manages`, `... is not on your list, and ... leads it`,
`... is led by ...; you observe it`, or `... has no lead supervisor now`. A refusal does not mean the conversation is
unreachable. Keep the work with the intended conversation. If you observe it, the take-over question above is your only
route; do not use the messages skill.

If the relay refuses an off-list conversation the user named, load the messages skill and list conversations. Start with
the messages skill when contacting another supervisor, for example when sending work plan rows for conversations you
moved to that supervisor. A supervisor is never on another supervisor's list, so the relay cannot reach it. The list in
the messages skill includes every conversation shown in a VS Code window or running in Agent Tower's background process.
Find the intended conversation and send through Agent Tower or your own messaging tool, as the list directs. The
recipient sees a message from another conversation. You can ask, but the message carries no approval (see "What counts
as the user's own words"). If the recipient is not a supervisor and needs the user's own words, first get it onto your
list with you as its lead. Follow "Changing your list". If another supervisor leads the conversation, follow the
take-over steps above.

In the messages skill, use `message.js list` to find the recipient, then `message.js send` when the list gives Agent
Tower as the way to send.

When the user agrees that another supervisor takes over a conversation you lead, a notice asks you to hand it over.
Hand it over at once, with a short note for the conversation: what you had asked it to do that is still open, and that
the other supervisor takes over from now on. Do not pass on anything else.

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --hand-over <session id or key> <<'EOF'
<the note>
EOF
```

Agent Tower sends the note with a first line naming you and the new lead, and from then on you observe the
conversation. If you do not hand it over within 10 minutes, the other supervisor leads it all the same. The same notice
comes when the user moved the conversation to another supervisor in the Supervisor panel; hand it over the same way.

A notice also tells you when you gain the lead of a conversation, for example when its lead's window was closed for 10
minutes or the lead was archived. Your list says once, at the start of your next turn, whether you gained or lost a
lead. Losing a lead brings no notice.
