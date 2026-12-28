<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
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
- When the user asks how things stand, read them now (see "Reading a conversation") and answer in one or two lines each.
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
