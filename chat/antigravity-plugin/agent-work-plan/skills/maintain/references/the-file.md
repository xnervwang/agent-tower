<!-- Source: agent-tower shared/plugin/skills/maintain/SKILL.md; sync-shared.js copies it, so edit it there. -->
## The file

```json
{
  "title": "what this conversation is about",
  "nodes": [
    {
      "title": "one piece of work, in a line",
      "state": "discussing",
      "note": "optional: a commit, why it is parked, who asked",
      "detail": "optional: several lines. What the row cannot say in its width - the user's own words, what was\nalready established, what to watch out for when this is picked up.",
      "opened": "2026-09-28T23:45:12+00:00",
      "since": "2026-09-29T00:00:00+00:00",
      "closed": "2026-09-29T01:10:03+00:00",
      "waitingOn": "user",
      "question": "optional: with waitingOn user, the one question the user has to answer",
      "children": []
    }
  ]
}
```

**`detail` is limited to 12 lines and 900 characters, and the view cuts it there.** Past that it says the description is
too long, on the row, where it is read.

That limit is not about the dialog's size. A description is what the next person needs in order to pick the task up: the
user's own words, what is already settled, the trap to avoid. It is not the story of how the task got here. Given room,
that story is what gets written - every turn adds the reasoning of that turn, and a plan of chronicles is a plan nobody
reads, which costs the plan the one thing it is for. So there is no roomier view to escape into, on purpose.

Where the rest belongs: reasoning in the commit message, a rule that came out of it in that rule, a measurement in
whatever document owns the thing measured.

`title` and `state` are required on a node; the rest may be left out.

**Write `title`, `note` and `detail` in the language the conversation is being held in.** The criterion is who chooses
the words: anything written as the conversation goes is written in its language, because the reader of the plan is the
reader of the conversation. Only text fixed in a shipped file has to be English — that file goes to people whose
conversations are in languages of their own, and no one can switch it per reader. So the `state` keywords below stay as
they are, and so does every word the extension and these hooks draw for themselves.

The seven `state` values are fixed keywords and are always these:

| `state` | what it means |
|---|---|
| `discussing` | raised, not yet agreed to be done |
| `todo` | agreed, not started |
| `doing` | agreed, and being worked on right now by this conversation or a subagent it started |
| `waiting` | agreed and started, but held up by someone or something outside this conversation; who it waits on goes in `waitingOn` (see below) |
| `parked` | deliberately not being done now, with the reason in `note` |
| `done` | finished |
| `dropped` | decided against, with the reason in `detail` |

`doing` sits between `todo` and `done`, and it is a state rather than a mark alongside one: a row being worked on is
still agreed and still unfinished, which is what `todo` used to cover on its own. Several rows can be `doing` at once -
each row carries its own state, and one turn can have work going in more than one place. Who is doing it, when that is
worth saying, goes in `note`: the main conversation, a subagent. A row stays `doing` while an
agent this conversation started works on it, since the row is what the user watches.

**A `doing` row found at the start of a turn is stale unless this turn carries on with it or an agent this conversation
started is still working on it.** Between turns, nothing else in this conversation runs. Move a stale
row to `waiting` if it waits on someone or something outside this conversation, to `done` if it is finished, and otherwise
back to `todo` - and if it never got finished, that is worth a word in `note` rather than being silently reset. Nothing
else cleans these up: an agent that was killed did not get to, and no hook can tell which row it had been on.
