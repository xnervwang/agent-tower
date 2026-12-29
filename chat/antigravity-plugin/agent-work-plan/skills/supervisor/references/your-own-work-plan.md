<!-- Source: agent-tower shared/plugin/skills/supervisor/SKILL.md; sync-shared.js copies it, so edit it there. -->
## Your own work plan

Rows in your plan are what you owe: something passed on and not yet acted on, a follow-up the user asked for at a
time, an order between conversations ("tell B once A has finished"). Put the conversation's name in each such row's
title.

An external request is something another person has to handle or answer: a code review (CR), a pull request on GitHub
or to someone else's repository, a GitHub issue, a JIRA issue, or a ticket. Each time a conversation you lead creates
an external request or learns that one of its external requests has changed state, it sends you one message whose first
line is `Message from "<title>" (<key>), not from the user:`; treat the message as that conversation's account. It
approves nothing and needs no reply. On the first report of a request, add a row to your own work plan waiting on
`someone`. Include the conversation's name in the row title. Record the request's link and current state in the row,
and update the state there with each later report. Close it when the request is merged, closed or withdrawn.

Before you tell the user a piece of work is done, check the external requests the conversation created for that work.
Each must be merged, closed or withdrawn. If any are still open, the work is not done: tell the user which ones and who
each one waits on.
