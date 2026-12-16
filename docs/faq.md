# FAQ

### Do I need the Claude Code or Codex VS Code extension?

No. Agent Tower runs `claude` and `codex` itself. If you have the Claude Code extension installed, Agent Tower uses the copy of `claude` that comes with it. See [Claude Code](claude.md) and [Codex](codex.md) for where Agent Tower looks for each program.

### Where did my data and settings from Claude Code Plus, Codex Plus or OpenCode Agent Plus go?

The first time Agent Tower started on your machine, it backed up those extensions' folders under `~/.agent-tower-migration/<time>/` and copied their work plans and other data into its own folders. It also carried over the settings you had changed in those extensions. See [Coming from another extension](migrate.md).

### Does a turn keep running if I close its tab?

Yes. With `agentTower.chat.runInBackground` on by default, a turn keeps running after you close its tab. The Conversations sidebar shows the conversation as working until the turn ends, then marks it unread. If you turn the setting off, [closing a conversation's chat tab stops its running turn](background.md).

### A conversation is missing from the Conversations sidebar. Where is it?

In the **Conversations** sidebar, check the filter menu, the search box and the agent filter. To open the filter menu, click the funnel button below the New bar. The list leaves out temporary conversations and, by default, background runs, sub-agents and empty conversations. Look in **Archived**, which is collapsed, or check another workspace. The sidebar shows [conversations that started in this window's folders](conversations.md#what-the-list-shows).

### Why did I get no notification?

Only the focused window shows notifications, and it skips conversations you can see in that window. You get at most one notification for a question in the plan, and none for a reply to a turn you didn't start. Check the three settings in [Turn notifications off](notifications.md#turn-notifications-off), and see [when you get a notification](notifications.md#when-a-notification-is-shown).

### Why do the status bar and the sidebar's badge show different numbers?

The [status bar](notifications.md#the-status-bar-count) counts conversations that need you across all projects on this machine. The sidebar's badge and its **Needs you** chip count only conversations in this window's project.

### Where is a conversation's plan file?

In the **Work plan** view's title bar, select **Agent Tower: Open the Work Plan File**. Rows closed for more than a day can move to a second file beside the [plan file](work-plan.md#open-the-plan-file).

### My Agent Tower chat tab stays blank.

VS Code allows 32 requests in flight across all webview tabs in all windows, including Agent Tower's chat tabs. A blank chat tab is likely waiting for a free request slot. [Raise the request limit, then quit and reopen VS Code](request-limit.md).

### How do I keep the agent from spending tokens on these features?

Click the token mode entry in the status bar, which shows a dashboard icon and the mode's short name. Choose **Interface features** to add nothing to the agent's context, or **Essential features** to leave out the brief, wake-ups and detached-command notices. To turn features off one by one, choose **Custom**. See [token costs](token-costs.md).

### Does it work over Remote-SSH?

Yes. Install Agent Tower on the remote machine. Both the extension and the agent programs it starts run there. Windows share notifications and conversation states only with [other windows connected to the same machine](known-limits.md#windows-of-one-machine).

### What happens to an archived conversation?

You can still open the conversation from **Archived**. Agent Tower deletes it 90 days after you archive it or 90 days after its last message, whichever is later, unless the conversation is pinned, open, running or waiting for you. You can also [delete it by hand](archive-and-delete.md) sooner.

### How do I get back a conversation I just closed?

Open **Recently closed** in the sidebar and choose the conversation. Right after you close it, you can also press Ctrl+Shift+T (Cmd+Shift+T on macOS) to [reopen the conversation](conversations.md#reopen-a-closed-conversation).

### A row says "this version of Agent Tower does not know this state".

A newer version of Agent Tower wrote the plan. Your version leaves that row out of the counts by state. Update Agent Tower; see [when the plan looks wrong](work-plan.md#when-the-plan-looks-wrong).

### Can I answer a question in another window's conversation?

Yes. The **Answer** view sends your answer to the window that shows the conversation. If the conversation isn't running, the view opens it first so you can [answer the question](conversations-panel.md#answer-a-conversation-that-is-in-another-window-or-not-running).
