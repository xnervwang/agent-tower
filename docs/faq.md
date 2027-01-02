# FAQ

### Do I need the Claude Code or Codex VS Code extension?

No. Agent Tower starts the `claude` and `codex` programs itself. If you have the Claude Code or Codex extension installed, Agent Tower uses the program that comes with it. For where else it looks, see [Claude Code](claude.md) and [Codex](codex.md).

### I used extensions that Agent Tower replaces. Where did my data and settings go?

If [those extensions](migrate.md) left data on your machine, Agent Tower makes a backup the first time it starts. The backup includes every file and folder the migration writes to or removes. Once the backup is in `~/.agent-tower-migration/<time>/`, Agent Tower copies your work plans and other data into its own folders and carries over the settings you changed in those extensions. See [Coming from another extension](migrate.md).

### Does a turn keep running if I close its tab?

Yes, if `agentTower.chat.runInBackground` is on, as it is by default. The **Conversations** sidebar shows the conversation as working until the turn ends, then marks it unread. If you turn it off, [closing the chat tab stops the turn](background.md).

### A conversation is missing from the Conversations sidebar. Where is it?

The **Conversations** sidebar leaves temporary conversations out of the list. After you close a temporary conversation, a line above the list shows how much time remains before it is deleted. See [Temporary conversations](temporary-conversations.md). By default it also leaves out background runs, sub-agents and empty conversations. Check the filter menu (the funnel button below the **New** bar), the search box and the agent filter. Expand **Archived sessions**, which starts collapsed. The sidebar also shows only [the conversations that started in this window's folders](conversations.md#what-the-list-shows), so the one you want may be in another workspace.

### Why did I get no notification?

In VS Code, only the [focused window](notifications.md#which-window-shows-a-notification) shows notifications, and it skips conversations open in its tabs or **Agent Tower Chat** sidebar. You get at most one notification for each question in a plan. Agent Tower skips the `"<title>" finished.` notification for a [turn that doesn't count as yours](notifications.md#which-turns-count-as-yours). See [When you get no notification for a reply](notifications.md#when-you-get-no-notification-for-a-reply) for the other exceptions. Check `agentTower.notifications.enabled`, `agentTower.notifications.finished` and `agentTower.notifications.waiting` as described in [Turn notifications off](notifications.md#turn-notifications-off). If you expected a [notification outside VS Code](notifications.md#notifications-outside-vs-code), make sure `agentTower.systemNotifications` is on; it's off by default. At least one window must have an Agent Tower page open, and your computer must allow notifications from VS Code.

### Why do the status bar and the sidebar's badge show different numbers?

The sidebar's badge and the **Needs input** count in its filter menu include only the conversations of this window's project. To see the count across all projects on this machine, check the [status bar](notifications.md#the-status-bar-count).

### Where is a conversation's plan file?

In the **Work plan** view's title bar, select **Agent Tower: Open the Work Plan File**. Rows closed for more than a day can move to a second file beside the [plan file](work-plan.md#open-the-plan-file).

### My Agent Tower chat tab stays blank.

It is most likely waiting for a free request slot. Agent Tower chat tabs share VS Code's limit of 32 requests at once with every other webview tab in every window. [Raise the request limit, then quit and reopen VS Code](request-limit.md).

### VS Code says "No view is registered with id: agentTower.agentFiles".

**Restart Extensions** starts the new version of Agent Tower, but the window keeps the earlier version's views and menus until it reloads. Click **Reload Window** in the notice, or run **Developer: Reload Window**.

### How do I keep the agent from spending tokens on Agent Tower's features?

Click the token mode entry in the status bar, which shows a dashboard icon, `Token mode:` and the mode's short name. **Interface features** adds nothing to the agent's context. **Essential features** leaves out the brief, wake-ups and detached-command notices; **Custom** lets you turn features off one at a time. See [token costs](token-costs.md).

### Does it work over Remote-SSH?

Yes. Install Agent Tower on the remote machine, where it also starts the agent programs. Windows share notifications and conversation states only with [windows connected to the same machine](known-limits.md#vs-code-windows-on-one-machine).

### What happens to an archived conversation?

You can still open it from **Archived sessions**. Agent Tower deletes the conversation 90 days after you archive it or 90 days after its last message, whichever is later. It keeps the conversation if it is pinned, open, running or waiting for you. You can [delete it yourself](archive-and-delete.md) before then.

### How do I get back a conversation I just closed?

Open **Recently closed** in the sidebar and choose the conversation. Right after you close it, Ctrl+Shift+T (Cmd+Shift+T on macOS) [reopens it](conversations.md#reopen-a-closed-conversation) with the **Agent Tower: Reopen Closed Conversation** command.

### A row says "this version of Agent Tower does not know this state".

A newer version of Agent Tower wrote the plan that row is in. Your version leaves that row out of every count. Update Agent Tower; see [When the plan looks wrong](work-plan.md#when-the-plan-looks-wrong).

### Can I answer a question in another window's conversation?

Yes. Use the **Answer** view to send your answer to the window that shows the conversation. If the conversation is not running, the view [opens it first](conversations-panel.md#answer-a-conversation-that-is-in-another-window-or-not-running).
