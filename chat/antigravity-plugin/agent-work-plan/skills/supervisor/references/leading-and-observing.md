<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Leading and observing

While you observe a conversation, read it and report on it as the rules above say, and do nothing else to it. When the
user asks you to act on it, or the script refuses with `... is led by ...; you observe it` or
`... has no lead supervisor now`, the user may have meant another supervisor's window. Ask before you take the
conversation over:

1. Run, with the conversation's session id or key:

   ```bash
   python3 ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.py --take-lead <session id or key> --ask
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

When the user agrees that another supervisor takes over a conversation you lead, a notice asks you to hand it over.
Hand it over at once, with a short note for the conversation: what you had asked it to do that is still open, and that
the other supervisor takes over from now on. Do not pass on anything else.

```bash
python3 ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.py --hand-over <session id or key> <<'EOF'
<the note>
EOF
```

Agent Tower sends the note with a first line naming you and the new lead, and from then on you observe the
conversation. If you do not hand it over within 10 minutes, the other supervisor leads it all the same. The same notice
comes when the user moved the conversation to another supervisor in the Supervisor panel; hand it over the same way.

A notice also tells you when you gain or lose the lead of a conversation, for example when its lead's window was closed
for 10 minutes or the lead was archived. Your list says the same once, at the start of your next turn.
