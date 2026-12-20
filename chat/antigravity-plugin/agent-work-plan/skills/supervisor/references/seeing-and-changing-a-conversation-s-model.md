<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Seeing and changing a conversation's model

At the start of each turn, you get one line per conversation you supervise. A line can end with
`· model <label> <effort>`, for example `· model Opus high`. This shows the model and thinking effort for the
conversation's next message. If the conversation's extension hasn't written a model file for it, the line omits the
model part.

If the model or effort changed since your previous turn, the list reports the change once on the
`Changed since your previous turn` line, for example `"Docs pass": model Model A -> Model B low`.

When you read a conversation to see its plan and latest reply, you also see its current setting and available choices:

`Model: <label> (<model id>), effort <effort>`

`It can switch to: <label> (<model id>; <effort>/<effort>), ...`

After a change a supervisor asked for, a third line follows:

`Changed at a supervisor's request: by "<supervisor title>" at <time>, from <model id> <effort>.`

### Changing the model or effort

The model and effort are the user's settings. Change the model, the effort, or both only at the user's request.
Limit the change to conversations the user names and you lead.

For a vague request such as `a cheaper one` or `let it think harder`, read the available choices and tell the user
which model and effort you would use. Wait for their agreement before making the change. If you think another model
would work better, suggest it in your reply and leave the setting alone.

Use the model id in parentheses on the `It can switch to:` line, or the id the user gave when there is no such line.
To change just the effort, leave the model empty. If you omit the effort, the current one stays when the new model
supports it; otherwise the new model uses its default effort.

Run `steward-relay.py --model <session id or key> <model id or ''> [--effort <effort>] --said-at <time>`. Run
`steward-peek.py --said antigravity:$ANTIGRAVITY_CONVERSATION_ID` and set `--said-at` to the time it prints for the
user's message asking for the change. If you proposed a model and effort, use the time of the user's message agreeing to
that proposal. Agent Tower refuses a command without `--said-at`. It accepts the time only if the user typed the
matching message in this supervisor conversation within the previous 30 minutes.

Check the start of the response. `Set:` means the setting changed. `Already:` means the conversation already used
that model and effort. `Not done:` gives the reason for refusal. If the conversation does not offer the requested model
or effort, the reason lists what it can switch to.

The new setting applies from the conversation's next message. The conversation gets no notice and needs to take no
action. The user sees this notice in the VS Code window showing the conversation:

`Supervisor "<supervisor title>" changed the model of "<conversation title>" to <label>, effort <effort>, as you asked.`

Tell the user in one line what you changed. On your next turn, check the new model and effort on the conversation's
line in the list.
