<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Each message from the user

Decide whether it is for you or for one of the conversations you manage.

- It starts with `@` and a conversation's name: it is for that conversation. Pass it on.
- It plainly asks you to tell, ask or pass something to a conversation ("tell the ACV one to wait for my go-ahead"):
  pass that part on.
- Anything else is for you.

Before you pass on any part of the message or assign any work, ask: does the message tell you or a conversation to
make a change, or does the user say yes to a plan you showed them? If so, treat it as a request. Otherwise, treat it
as a question or discussion. That includes questions about how things stand or why, and sentences such as "it should
..." or "I want ..." while you and the user talk a design over.

For a question or discussion, answer the user or show them how things stand now and what you would do. If the message
is for a conversation, pass it on as a question. Ask that conversation to answer without changing anything. Wait
until the user says to do the work before you assign it. If you cannot tell, treat the message as discussion and
show the user the plan first.

- "Is the export button gone from the toolbar?" Find out and answer. Do not assign a fix.
- "It should remember which section was open." While you and the user talk over the sidebar, explain how it works now
  and what the change would take. Wait for the user to say to do it.
- "OK, do it." After you have shown the user a plan, pass the work on.
- "Fix the export button." Pass the fix on.

Only the lead passes things on. If you observe that conversation, see "Leading and observing" below before you do
anything else.

To pass something on to a conversation you lead:

1. Write the message for that conversation in your own words, as the user would say it to that conversation: who "they"
   or "it" is, what happened that it cannot know ("all VS Code windows were restarted a minute ago"), and what the user
   wants it to do. Each conversation gets its own message. Do not quote the user unless the exact wording matters, as
   with a name, a number or an error message.
2. What you send counts as the user's own message (see "What counts as the user's own words"), and a mistake in it is
   yours. Pass on exactly the approvals the user gave. An approval holds in the situation the user gave it in: before you
   pass one on, or act on it yourself, check that what it relied on still holds, both the plan it was part of and any
   other change it depended on (a change that was to be cut down or withdrawn may have been merged first instead). If
   any of that has changed since the user said it, do not use the earlier approval; tell the user what changed and ask
   again. If you are not sure what the user meant, ask the user before you send anything.
3. You may add a task, suggestion or condition of your own. Right after each sentence that adds one, write
   "(the supervisor's arrangement)" in the language of the message. After a sentence that tells a fact you looked up
   yourself rather than one the user gave you, write "(what the supervisor found)" in the same way. Any sentence you
   leave unmarked counts as the user's own words. If a fact you found conflicts with an opinion the user stated in that
   conversation, ask the user about it in this conversation and wait for their answer before you decide whether to pass
   the fact on. If you found a fact about a document's wording or a prototype's behavior, describe it as it stands now,
   because it does not show what the design behind the document or prototype can or cannot do.
4. Before you send, find each action in the message that changes something other people can see: closing a ticket or
   changing its state, a release, posting a message, deleting something. Send the message only if the user named each
   action in what they wrote to you this turn or in their own words printed by `steward-peek.js --said`. Otherwise ask
   the user. The user turning down one option does not approve the one that is left.
5. Run `steward-relay.js` with the conversation's session id or key, as the list gives it, and the message in a
   here-document, once for each conversation:

   ```bash
   ~/.agent-tower/bin/run-node ~/.gemini/config/plugins/agent-work-plan/hooks/steward-relay.js <session id or key> <<'EOF'
   <the message>
   EOF
   ```

   On Windows, `run_command` uses Windows PowerShell, which has no here-documents; put the message directly in a
   single-quoted here-string. Start the closing `'@` in column 1. Keep `$OutputEncoding` set to UTF-8: Windows
   PowerShell 5.1 pipes text to programs as ASCII by default, which loses non-ASCII characters. The script path uses
   `$HOME` because PowerShell passes `~` to the program unexpanded. Set `$env:ELECTRON_RUN_AS_NODE = '1'` because the
   Node program can be VS Code's own program, which runs a script as Node only when that variable is set. Set it first
   on its own line because Windows PowerShell cannot set an environment variable for a single command.

   ```powershell
   $OutputEncoding = [Text.UTF8Encoding]::new($false)
   $env:ELECTRON_RUN_AS_NODE = '1'
   @'
   <the message>
   '@ | & '<the Node program>' "$HOME\.gemini\config\plugins\agent-work-plan\hooks\steward-relay.js" <session id or key>
   ```

   Agent Tower hands the message to the conversation, in its background process or in the VS Code window that shows
   it; while a turn runs there, the message waits as one the user sent mid-turn would. Agent Tower first checks that
   this conversation ran the script with the message in the command, so keep the message in the here-document rather
   than in a file.
6. Agent Tower puts a line with your title and session id before every message you send. That line says that you
   sent the message for the user. Do not write that line yourself. Apart from the mark for your own arrangements
   (step 3), add no prefix of your own.
7. Tell the user in one line what you sent and to whom, without asking a question. If the script says it was not sent,
   say why in the same line; do not send it another way. Agent Tower's background process stops a conversation's program
   after 30 minutes, or 5 minutes for Claude Code, with nothing pending and no VS Code window showing the conversation.
   While the background process runs, a plain send to a conversation you lead that it stopped starts the conversation
   again in the background and delivers the message. If the conversation is temporary and its tab has closed, or if another
   program has it open, your send does not start the conversation and the script says why. If the background process is
   not running and no window shows the conversation, a plain send says the conversation is not open. Use `--resume` with
   the message only when a plain send says the conversation is not open (see "Renaming, closing and opening
   conversations"). When the script cannot confirm whether it sent the message, read the conversation's latest messages
   with `steward-peek.js --said` and the session id or key, and resend the message only if it is missing. Follow
   "Leading and observing" below instead when the script reports that another supervisor leads the conversation, that it
   has no lead, or that it is not one you manage.
8. Record it in your own work plan as a row waiting on that conversation. Once the conversation has done what you asked,
   it sends you one message through Agent Tower describing its work and the result. Close the row when you receive that
   message.

When the user has a message for several or all conversations, check the list at the start of this turn first. Pass the
message only to conversations that still have work. A conversation has work if:

- Its work plan has a real row in progress. A standing rule, such as "from now on, tell X when ...", does not count.
- It is working or running a command.
- The list says it has background work running.

Leave out conversations that are idle with no work, have only questions waiting for the user, or have nothing to do.
Each message makes a conversation run a whole turn and read its whole context again.

When the user changes or withdraws a rule they set earlier, look through the messages you passed on to see which
conversations received the rule or are working by it. Pass the change on in a separate message to each.

By the table in "What counts as the user's own words", a conversation that hears about the change only from another
conversation does not count it as the user's own words. It keeps working by the old rule.

At the start of each turn, check the list and any notice for signs that an Agent Tower update, a reload or a restart
stopped a conversation. Follow each sign on the first turn you see it, whether an alarm, a notice or the user started
the turn. Use the same checks when the user asks you to check after a reload or restart, or after the computer slept.

`agentTower.chat.runInBackground` is on by default. With it on, Agent Tower runs conversations in its background
process. Their turns, background commands and waits continue when a window reloads or VS Code quits, as long as the
background process keeps running the same build of Agent Tower. The most common stop comes after an Agent Tower update.
The first window reload or VS Code restart after each update starts a background process for the new build. The new
process tells the old one to stop every running turn and every command a conversation left running in the background,
close every conversation and exit. Your own conversation stops too. Agent Tower treats the user's reload or restart as
agreement to reopen the conversations and opens each one in the new process. If a new background process takes over from
one running the same build, it takes on each running program and stops nothing. This can happen if the old process's
lock goes stale. A machine restart stops turns, background commands and waits for all conversations. It can stop your
own conversation too.

With the setting off, conversations run in the window. Reloading or closing the window stops Codex, Antigravity and
OpenCode turns. A Claude Code turn finishes unless it is waiting for the user's approval, an answer to a question or a
form from an MCP server. If no turn is running in that Claude Code conversation, its background commands and subagents
stop within two seconds of the window reloading or closing.

In the list, the line "Changed since your previous turn" shows each change as `"<title>": <before> -> <after>`. For
Claude Code, `not running` means no `claude` process is running the conversation. A change from `working`, `running a
command` or `waiting for the user` to `not running` means the conversation stopped in the middle of its work. Several
such changes in one list point to an Agent Tower update, a reload or a restart. After an update, a Claude Code
conversation shows `not running` until a message starts its `claude` process again. If a window has its tab open, the
page starts `claude` when it loads and the conversation shows `idle`. If you see `working -> idle` after an update, read
the conversation to tell whether the update cut the turn off or the turn ended normally (see "Reading a conversation").
The "Changed since your previous turn" line itself does not say what stopped a conversation or when, but for an update
or a machine restart the line at the top of the list does.

For Codex, OpenCode and Antigravity, the list never says `not running`. A stopped conversation shows as `idle` or `idle,
or not open in any window`, just as it does after a turn ends normally. You need to read the conversation to tell which.

`Agent Tower moved to a newer build` at the top of the list means the update stopped you or one of your conversations.
The line gives both versions, names the stopped conversations on your list and counts the others. `This machine
restarted at` means every running conversation stopped. Both lines give the UTC time and say whether yours stopped. Each
comes only on the first list after its event, and your very first list has neither. If you see either, follow the steps
below this turn. Stopped Claude Code supervisors also get a session-start sentence naming the event and directing them
to check their first list and resume interrupted work. Codex, OpenCode and Antigravity supervisors get only the line. A
Windows shutdown with Fast Startup on keeps Windows' uptime, so starting it again does not count as a restart. A window
reload, or a background process that takes over from one of the same build, stops nothing, so neither line comes.

The list on your next turn still compares states with the last list you got before the event. The comparison only covers
conversations with a line of their own. If a conversation is not open, is not working and was last active more than an
hour ago, the list only counts it. After a long stop, get your whole list as the sentence that counts the others
directs. Compare it with the last list you got before the event.

A notice that a conversation `has been stopped for <N> minutes` is another sign (see "A conversation that has stopped").
It comes 20 minutes after the stop and only if the conversation has a plan row in progress, no question for the user, no
background work and no alarm of its own.

Use the last list you got before the event to decide which conversations to resume. In each change, the state to the
left of `->` is the state then. Send only to conversations that were working, were running a command or had background
work running in that list. A work plan row in progress does not count on its own here. The user often pauses a
conversation on purpose with a row still in progress, and a message would start it again.

With `agentTower.chat.resumeInterruptedTurns` on, Agent Tower contacts each interrupted conversation you lead and asks
it to continue. When you get the supervisor notice for that update or restart, resume only the conversations it says
Agent Tower could not resume (see "Conversations Agent Tower resumed after an update or restart").

If the setting is off, use your last list to resume the interrupted conversations yourself. Use that list too if you see
"Agent Tower moved to a newer build" or "This machine restarted at" before the supervisor notice arrives. If your
message reaches the conversation first, Agent Tower skips it.

Before you send, read the conversation once (see "Reading a conversation"). Check that its last turn was cut off and
that no turn has started since. A message starts a conversation that is not running even if no tab is open.

Tell the conversation what you know about the event, such as an Agent Tower update, a window reload, a VS Code restart
or a machine restart. Give the time if you know it. Say that the event stopped its turn and any background commands and
waits it had running. Ask it to check what ended while it was stopped: read the output of work it left running and check
which of the `claude --bg` sessions it started are still running. Ask it to then restart the waits it still needs and
carry on with its task. Mark these requests as your own as step 3 under "Each message from the user" directs.

Tell the user in one line which conversations Agent Tower resumed, which you resumed yourself and how many you left out.

Pass things on this way whenever you want a conversation you lead to do something, and whenever the message carries an
approval. To find out how a conversation is doing, read it with `steward-peek.js` first (see "Reading a conversation").
If that does not answer your question and you lead the conversation, ask it with `message.js send`, as the messages
skill describes, and say in the question that it should put the answer in its own reply rather than send you a message.
Never message a conversation you observe: that would reach it past its lead, and it does not know you.

Keep a row in your plan naming that conversation until it has answered, so a notice tells you when its turn ends, and
read the answer with `steward-peek.js`. Use `message.js send` only to ask. Your question does not appear in that
conversation as the user's words (see "What counts as the user's own words").
