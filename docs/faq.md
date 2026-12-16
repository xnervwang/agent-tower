# FAQ

### Do I need the Claude Code or Codex VS Code extension?

No. Agent Tower starts the `claude` and `codex` programs itself. If you have the Claude Code or Codex extension installed, Agent Tower uses the program that comes with it. For the locations Agent Tower checks, see [Claude Code](claude.md) and [Codex](codex.md).

### Where did my data and settings from Claude Code Plus, Codex Plus or OpenCode Agent Plus go?

If those extensions left data on your machine, Agent Tower backs up every file and folder the migration writes to or removes the first time it starts. It stores the backup under `~/.agent-tower-migration/<time>/` before it copies anything. It copies your work plans and other data into its own folders and carries over the settings you changed in those extensions. See [Coming from another extension](migrate.md).

### Does a turn keep running if I close its tab?

Yes, if `agentTower.chat.runInBackground` is on, as it is by default. The **Conversations** sidebar shows the conversation as working until the turn ends, then marks it unread. If you turn it off, [closing the chat tab stops the turn](background.md).

### A conversation is missing from the Conversations sidebar. Where is it?

The **Conversations** sidebar leaves out temporary conversations and, by default, background runs, sub-agents and empty conversations. Check the filter menu (the funnel button below the **New** bar), the search box and the agent filter. Expand **Archived**, which starts collapsed. The sidebar also shows only [the conversations that started in this window's folders](conversations.md#what-the-list-shows), so the one you want may be in another workspace.

### Why did I get no notification?

Only the focused window shows notifications, and it skips conversations you can already see in that window. You get at most one notification for a question in a plan and none for the reply to a turn you did not start. Check `agentTower.notifications.enabled`, `agentTower.notifications.finished` and `agentTower.notifications.waiting` as described in [Turn notifications off](notifications.md#turn-notifications-off).

### Why do the status bar and the sidebar's badge show different numbers?

The sidebar's badge and its **Needs you** chip count only this window's project. To see the count across all projects on this machine, check the [status bar](notifications.md#the-status-bar-count).

### Where is a conversation's plan file?

In the **Work plan** view's title bar, select **Agent Tower: Open the Work Plan File**. Rows closed for more than a day can move to a second file beside the [plan file](work-plan.md#open-the-plan-file).

### My Agent Tower chat tab stays blank.

A blank chat tab is most likely waiting for a free request slot. VS Code allows 32 requests at once across all webview tabs in all windows, including Agent Tower chat tabs. [Raise the request limit, then quit and reopen VS Code](request-limit.md).

### How do I keep the agent from spending tokens on Agent Tower's features?

Click the token mode entry in the status bar, which shows a dashboard icon and the mode's short name. Choose **Interface features** to add nothing to the agent's context. **Essential features** leaves out the brief, wake-ups and detached-command notices; **Custom** lets you turn features off one at a time. See [token costs](token-costs.md).

### Does it work over Remote-SSH?

Yes. Install Agent Tower on the remote machine. It runs there and starts the agent programs there too. Windows share notifications and conversation states only with [windows connected to the same machine](known-limits.md#windows-of-one-machine).

### What happens to an archived conversation?

You can still open it from **Archived**. Agent Tower deletes the conversation 90 days after you archive it or 90 days after its last message, whichever is later. It keeps the conversation if it is pinned, open, running or waiting for you. You can [delete it by hand](archive-and-delete.md) sooner.

### How do I get back a conversation I just closed?

Open **Recently closed** in the sidebar and choose the conversation. Right after you close the conversation, Ctrl+Shift+T (Cmd+Shift+T on macOS) [reopens it](conversations.md#reopen-a-closed-conversation) with the **Agent Tower: Reopen Closed Conversation** command.

### A row says "this version of Agent Tower does not know this state".

A newer version of Agent Tower wrote that plan. Your version does not count that row in any state. Update Agent Tower; see [When the plan looks wrong](work-plan.md#when-the-plan-looks-wrong).

### Can I answer a question in another window's conversation?

Yes. Use the **Answer** view to send your answer to the window that shows the conversation. If the conversation is not running, the view opens it first so you can [answer the question](conversations-panel.md#answer-a-conversation-that-is-in-another-window-or-not-running).
