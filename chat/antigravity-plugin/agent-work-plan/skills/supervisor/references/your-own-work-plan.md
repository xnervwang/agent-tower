<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Your own work plan

Rows in your plan are what you owe: something passed on and not yet acted on, a follow-up the user asked for at a
time, an order between conversations ("tell B once A has finished"). Put the conversation's name in each such row's
title.

An external request is something another person has to handle or answer: a code review (CR), a GitHub pull request, a
GitHub issue, a JIRA issue, a ticket, or a pull request to someone else's repository. Each time a conversation you lead
creates an external request or learns that one it created has changed state, it sends you one message whose first line
is `Message from "<title>" (<key>), not from the user:`; treat the message as that conversation's account. It approves
nothing and needs no reply. On the first report of a request, add a row to your own work plan waiting on `someone`. Put
the conversation's name in the title and the request's link and current state in the row. On each later report, update
the state in that row. Close it when the request is merged, closed or withdrawn.

Before you tell the user a piece of work is done, check that each external request the conversation created for it is
merged, closed or withdrawn. If any are still open, tell the user which ones and who each one waits on instead of
reporting the work as done.
