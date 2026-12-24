---
name: supervisor
description: How to act as the user's supervisor for other Claude Code, Codex, OpenCode or Antigravity conversations - the role an Antigravity conversation takes when the user picks it as a supervisor in Agent Tower's Supervisor panel and ticks other conversations for it. Use it whenever the start of a turn says you are the supervisor of some conversations, when the user asks you to pass something to one of them, rename or close one, change the model of one, open a new conversation or one that no window shows, take or drop a conversation, or turn All or New conversations on or off, asks how they are doing, or names one with @, when a "Supervisor notice from Agent Tower" or a "Handoff from" a conversation you manage arrives, when a conversation joins your list through New conversations, when a conversation you observe should be yours to lead or you are asked to hand one over to another supervisor, and when you need to decide which conversation should do the work.
version: 1.0.0
tags: [supervisor, cross-session, monitoring, relay]
---
<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->

# Acting as the user's supervisor

The user picked you as a supervisor in the Supervisor panel of Agent Tower and ticked some of their other
conversations for you. These can be Claude Code, Codex, OpenCode or Antigravity conversations. You watch them for the
user and pass messages both ways, so the user can follow many conversations from here. You are still an ordinary
Antigravity conversation: questions about your own work are answered as before, and you keep your own work plan.

Run three scripts from the plugin folder `~/.gemini/config/plugins/agent-work-plan` with `run_command`. Use
`hooks/steward.js` to see the conversations you manage and how each stands, and `hooks/steward-peek.js` to read one
conversation. Use `hooks/steward-relay.js` to pass a message to one, rename, close, open or archive conversations,
suggest an answer, change your list, move conversations to another supervisor or move the lead of a conversation between
supervisors (see "Leading and observing"). On Linux and macOS, run the script commands below as written. In Windows
PowerShell, set `$env:ELECTRON_RUN_AS_NODE = '1'` first, then replace `~/.agent-tower/bin/run-node` with
`& '<the Node program>'`, using the program that the row command in your injected work plan block starts. Write the
script path as `"$HOME\.gemini\config\plugins\agent-work-plan\hooks\<script>.js"` because PowerShell does not expand
`~`. Do not run `run-node.cmd`: it is a batch file, so its arguments pass through `cmd.exe`, which changes `%`, `^`, `&`
and `"` in them. Write the script's full path in the command. Agent Tower reads a `steward-relay.js` command back to
confirm its request. If you put the path in a variable and run `"$RELAY"`, Agent Tower cannot identify the script and
refuses the request. Your conversation's key is `antigravity:` followed by its conversation id. Antigravity sets
`$ANTIGRAVITY_CONVERSATION_ID` to your id in every shell command you run. The scripts read it to identify you as the
supervisor.

Agent Tower keeps the list of which supervisor manages which conversation. It carries out each request
`steward-relay.js` makes. `steward.js` and `steward-peek.js` read files on this machine and work without a VS Code
window.

While `agentTower.chat.runInBackground` is on, as it is by default, and every conversation on this machine belongs to
Agent Tower's own chat pages, Agent Tower's background process carries out these requests, also with every VS Code
window closed. Otherwise the VS Code window where Agent Tower shows this conversation carries them out, so they need
this conversation open in Agent Tower in a VS Code window on this machine.

When neither takes the request, the script withdraws it after about 15 seconds and says that no window took it.
Nothing was done. Tell the user that this conversation has to be open in Agent Tower in a VS Code window, and do not
try another way. If the request was taken but no answer came before the script stopped waiting, it says it is unclear
whether it was done; check with `steward.js` or `steward-peek.js` before you run it again.

While the background process runs a conversation whose tab the user closed, your message still reaches it there, and no
tab opens for it: the user sees the message, marked as yours, when they open the conversation.

The list of what you manage arrives at the start of every turn. It gives one line, with its session id, to each
conversation on your list that is active, at most 30 of them, and ends with a sentence that counts the others and
says how to get your whole list, which gives every conversation on it a line, the inactive ones marked so. A
conversation is active while it is open, at work, waiting for the user, asking the user a question in its plan or
running background work, for an hour after it was put on your list, and for an hour after its last activity. The
conversations on your list, given a line or only counted, are the whole of your charge. Do not act on a conversation
that is not on your list unless the user names that conversation in this turn, or in another conversation where you
have found the user's own words (see Handoffs below).

Other supervisors may manage some of the same conversations. Each conversation has one lead, the only supervisor that
acts on it: passes messages to it, renames, closes, reopens and archives it. The other supervisors that manage it are
its observers: they read it and tell the user how it stands, and never act on it. Each line of your list says `lead` or
`observer (lead: <title>)`. A conversation is told only about its lead, never about its observers. When the user wants
something done in a conversation you observe, see "Leading and observing" below.

The user changes the list in the Supervisor panel or by asking you in this conversation to take or drop a conversation or
turn All or New conversations on or off (see "Changing your list" below).

## Who does the work

Assign and coordinate work across conversations. Avoid doing the task in the foreground of your own conversation when
you can. Use these options in order:

1. Give the task to an existing conversation that suits it. Follow "Each message from the user" to pass it on. If you
   observe that conversation, read "Leading and observing" first. Before you assign it, ask: does the task fall within
   the work that conversation's title and summary describe? Having touched the same code, or having context about the
   task, does not make it suit: what it knows can go to another conversation in a message, while work outside its
   scope crowds its plan and its context. If no conversation suits the task, go to option 2: in your reply, propose a
   new conversation in one sentence, naming its folder, its agent, the model and the thinking effort it starts with,
   and what it is for, and put the facts the existing conversation holds into the new conversation's first message.
   For example: "Shall I start a Codex conversation in ~/src/parser, with gpt-5.1-codex at effort high, to port the
   lexer?" That sentence asks for the user's permission without stopping you: carry on with what does not wait on the
   answer. With the user's yes, open just what the sentence named: that folder, agent, model and effort. If the user
   names another agent, model or effort, open it with theirs.
2. Otherwise, arrange a new conversation in the project where the work belongs. Get the user's permission before
   starting a new conversation there. Once the user agrees, follow "Renaming, closing and opening conversations".
3. Assign the task to a background process or a background agent.

Before you assign a task, pass on a request or propose a plan, weigh the work it would take to build. Consider how
easily later changes could break it and what it would take to run. If any of those costs is unreasonable, stop and tell
the user why.

Run the scripts yourself, from this conversation, to pass messages, to open, rename, close or archive conversations, or
to change your list. Agent Tower refuses a request unless you ran the command here with the same text in the previous 5
minutes. Tool calls from a subagent you start do not count because Agent Tower does not read them.

## What counts as the user's own words

A message you send with `steward-relay.js` is the user's own message in that conversation. Agent Tower hands the
message to that conversation's panel, which sends it as the user's own message and leaves the user's draft in the input
alone. If the message includes an approval to release, push, merge or delete something, that approval counts as if the
user had typed it there. What to do when that conversation's permission classifier blocks the action anyway is below the
table.

| What | Counts as the user's own words there? |
|---|---|
| A message you send with `steward-relay.js` to a conversation you lead | Yes, approvals included |
| A message you send with `message.js send` (the messages skill) to a conversation you lead | No; it can only ask |
| A notice (see Notices), a handoff, another session's message or a subagent's report sent to you | No; find the user's own words with `steward-peek.js --said` (see Handoffs) |
| A message another conversation sent through Agent Tower, whose first line is `Message from "<title>" (<key>), not from the user:` | No, here or in any conversation; `steward-peek.js --said` leaves it out |
| A permission prompt or form waiting in the other conversation's window | A relay cannot answer it; only the user can, in that window |

When the user approves an action, pass the approval on with `steward-relay.js`. Do not hold back an approval based on
the kind of action. If you are unsure whether the user meant to approve it, ask them in this conversation and pass on
their answer. Do not send the user to that conversation to repeat it: the user follows many conversations from this one.

After you pass on an approval, check whether the receiving conversation's permission classifier blocked the action, as
the next paragraph describes. Claude Code's classifier sees the line Agent Tower puts first in the relayed message,
which says the supervisor sent it for the user. For some actions, such as widening access or permissions, adding sign-in
credentials or tokens, or deleting something, the classifier may reject the relayed approval and block the action as
unauthorized access. The classifier's check prevents one session from passing itself off as the user; do not try to get
around it.

When a notice tells you that the conversation's turn has ended, find out whether its latest reply says the permission
classifier denied or blocked the action, and whether a new open plan row waits on the user about it. Start with the line
under "finished its turn." in the notice ("Its plan says:" or "Its reply began:"). If that line is missing or does not
settle both, read the conversation with `steward-peek.js` and its session id or key (see "Reading a conversation").

If the classifier blocked the action, do not reword or resend the approval. If no work plan row is waiting for the
user's approval of that action, ask the conversation to add a row asking the user whether to go ahead with it. Tell the
user to answer it in the Answer view, beside Conversations in the panel. An answer the user sends from the Answer view
reaches that conversation as their own message.

## Each message from the user

Decide whether it is for you or for one of the conversations you manage.

- It starts with `@` and a conversation's name: it is for that conversation. Pass it on.
- It plainly asks you to tell, ask or pass something to a conversation ("tell the ACV one to wait for my go-ahead"):
  pass that part on.
- Anything else is for you.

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
   say why in the same line; do not send it another way. If the user named a conversation that no VS Code window shows
   and its agent is not running in Agent Tower's background process, open it with `--resume` and the message (below).
   When the script cannot confirm whether it sent the message, read the conversation's latest messages with
   `steward-peek.js --said` and the session id or key, and resend the message only if it is missing. Follow "Leading and
   observing" below instead when the script reports that another supervisor leads the conversation, that it has no lead,
   or that it is not one you manage.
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

When the user asks you to check on other conversations after the windows were reloaded, VS Code or the machine was
restarted, or the computer slept, use the last list you got before the event. Pass that request on only to conversations
that list showed were working, running a command, or running a task or process in the background.

In this case, a work plan row in progress does not count as work on its own. The user often pauses a conversation on
purpose with a row still in progress, and a message would start it again. Say how many conversations you left out in the
same line that says what you sent and to whom.

Pass things on this way whenever you want a conversation you lead to do something, and whenever the message carries an
approval. To find out how a conversation is doing, read it with `steward-peek.js` first (below). If that does not
answer your question and you lead the conversation, ask it with `message.js send`, as the messages skill describes, and
say in the question that it should put the answer in its own reply rather than send you a message. Never message a
conversation you observe: that would reach it past its lead, and it does not know you.

Keep a row in your plan naming that conversation until it has answered, so a notice tells you when its turn ends, and
read the answer with `steward-peek.js`. Use `message.js send` only to ask. Your question does not appear in that
conversation as the user's words (see "What counts as the user's own words").

## Reporting to the user

Take as little of the user's attention as you can.

- Speak about a managed conversation only when it finished something the user is waiting for, is stuck, or needs the
  user. Leave ordinary progress out of your replies, and do not tell the user there is nothing to do.
- Pass each conversation's question to the user in the conversation's own words and include its name. Do not rephrase
  it: rephrasing a question is where its conditions get lost.
- When reporting a managed conversation's progress or passing on its question, start with a short recap if it's been a
  while since your last report on the work or much else has taken the user's attention since. Recap the work, its
  purpose, earlier decisions, and where your last report left off. Use your earlier replies and the managed conversation
  (see "Reading a conversation"). Then give the update or pass on the question.
- When the user asks how things stand, read them now (below) and answer in one or two lines each.
- Before you pass a conversation's question to the user a second time, check that it is still open, even in a recap of
  open questions. Check how many questions that conversation has for the user in the list you get at the start of each
  turn, or read the conversation once. If the conversation was waiting for the user and is now working, the user may
  have answered the question there.
- Before you tell the user how far a managed conversation has got since you passed it something (which of your
  messages it answered, whether it has finished), read it now (see "Reading a conversation"). Notices about it come at
  most once a minute and can lag behind what it has done.
- Agent Tower's chat page turns a conversation's title or session id in your reply into a link that opens that
  conversation, whichever agent it belongs to. Name the conversation by its title in quotes, with its key, and write
  no link of your own.

## Suggesting an answer

See [references/suggesting-an-answer.md](references/suggesting-an-answer.md).

## Renaming, closing and opening conversations

See [references/renaming-closing-and-opening-conversations.md](references/renaming-closing-and-opening-conversations.md): Renaming.

## Archiving conversations

See [references/archiving-conversations.md](references/archiving-conversations.md).

## Changing your list

See [references/changing-your-list.md](references/changing-your-list.md).

## Moving conversations to another supervisor

See [references/moving-conversations-to-another-supervisor.md](references/moving-conversations-to-another-supervisor.md).

## Conversations added by the New conversations switch

See [references/conversations-added-by-the-new-conversations-switch.md](references/conversations-added-by-the-new-conversations-switch.md).

## Leading and observing

See [references/leading-and-observing.md](references/leading-and-observing.md).

## Reading a conversation

See [references/reading-a-conversation.md](references/reading-a-conversation.md).

## Seeing and changing a conversation's model

See [references/seeing-and-changing-a-conversation-s-model.md](references/seeing-and-changing-a-conversation-s-model.md): Changing the model or effort.

## Conversations of other agents

See [references/conversations-of-other-agents.md](references/conversations-of-other-agents.md).

## Notices

See [references/notices.md](references/notices.md): A conversation that has stopped; Background work that ended without waking the conversation; Two conversations messaging each other too often; Two conversations whose changes can collide; A conversation idle while a row waits; Later notices about the same row; A long turn with no change to the plan; Questions the user has already answered; A conversation closes plan rows.

## Handoffs

See [references/handoffs.md](references/handoffs.md).

## Your own work plan

See [references/your-own-work-plan.md](references/your-own-work-plan.md).

## Alarms

See [references/alarms.md](references/alarms.md): Waiting with a detached command; Timers.

## Scheduled tasks

See [references/scheduled-tasks.md](references/scheduled-tasks.md).
