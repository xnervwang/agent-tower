<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Suggesting an answer

When you pass on a question from the work plan of a conversation you lead and have a specific answer to suggest, put a
draft in Agent Tower's Answer view. If you don't know what the user wants, ask them.

This is especially useful when the conversation's permission classifier blocked an approval you passed on. If a work
plan row is waiting for the user's answer and the user has already told you what they want, draft that answer. The user
must answer the row themselves.

Use the row number, such as `3` or `2.1`. Word the draft as the user would send it. Start with the answer itself,
without a line naming you or introducing the answer.

```bash
~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js --draft <session id> <row> <<'EOF'
<the answer you suggest, worded as the user would send it>
EOF
```

As with a plain message, you can use the key `<source id>:<session id>` to name another agent's conversation. Only the
conversation's lead can draft. The relay refuses both drafts and plain messages from observers.

In the VS Code window displaying your conversation, Agent Tower opens the row's question in the Answer view beside
Conversations in the panel and fills in your draft. If no VS Code window shows you, the background process sends the
draft to a window that shows the conversation you are answering. If no window that shows either conversation takes the
draft, it goes to another VS Code window. The script tells you which kind of window took it and asks you to tell the
user where it is. Nothing is sent. The user reads the draft, can edit it, and clicks Send. The receiving conversation
gets the answer as a message from the user.

If the user has already typed an answer to that question in this window or cleared the draft, the window preserves what
they left in the Answer view. The script prints `Not drafted:` and the reason. Do not try again for that question. The
script also prints `Not drafted:` when the row is not waiting for the user's answer.

Unless the user has edited the draft, it goes away when the row no longer asks that question, for example because
someone answered it elsewhere or reworded it.

After the window accepts the draft, tell the user in one line which conversation and row it is for and which VS Code
window has the suggested answer in its Answer view for them to check and send. Use the window description the script
gives you. Never tell the user it was sent or that the conversation received it.
