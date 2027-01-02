# Agent Tower

When you watch each agent conversation yourself, answer its questions and approve its tool calls, you can keep about three to five conversations going at once. With Agent Tower, you run dozens: hand out tasks and spend your day talking to one supervisor that brings you only what needs your decision. A Claude Code, Codex, Antigravity or OpenCode conversation can supervise conversations of all four agents, and together the four agents give you access to dozens of models. Conversations on the same machine can work on a job together by sending questions, answers and results across agents and models.

![A Claude Code supervisor conversation and the eleven Claude Code, Codex and OpenCode conversations it manages in the Supervisor panel](images/shots/overview.png)

Agent Tower runs conversations in its own background process, so they keep working when you close a tab or quit VS Code; pending questions and tool approvals wait for you.

Each conversation tracks its tasks and their status in a plan. Agent Tower collects questions from every conversation's plan in the workspace so you can answer them in one place without opening the conversations. The supervisor reads the plan and latest reply of each conversation it manages and gets a notice from Agent Tower when a conversation needs you or stops with a task still in progress.

## Install

Install Agent Tower from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) or [Open VSX](https://open-vsx.org/extension/xnervwang/agent-tower) for VS Code 1.96 or later on Linux, macOS or Windows. With Remote-SSH, install it on the remote machine where the agents run.

If Agent Tower cannot find an agent's program, it offers to install it; see [Install the agents](docs/install-agents.md). It sets up its work plan plugin in Claude Code, Codex, Antigravity and OpenCode. The first time you send a message from one of its chat pages, a card asks you to choose a token mode that controls how much text the plugin adds to the agent's context.

Click **Agent Tower - Conversations** in the activity bar, then **New in tab** or **New in sidebar** in the **New** bar at the top of the conversation list to start a conversation. To make it a supervisor, keep it in front, open **Supervisor** in VS Code's bottom panel and tick the conversations it should manage.

## What it adds to VS Code

### Activity bar

- [Agent Tower - Conversations](docs/conversations.md): lists this workspace's Claude Code, Codex, Antigravity and OpenCode conversations and starts new ones from the **New** bar; its badge counts conversations waiting for you.
- [Work plan](docs/work-plan.md#open-the-work-plan-view): the **Agent Tower** icon shows the plan of the conversation you last brought forward; its badge counts tasks still to do.
- [Agent Files](docs/agent-files.md): the section below **Work plan** under the **Agent Tower** icon, closed until you open it, lists skills, rules, agents, commands and prompts for Claude Code, Codex, Antigravity and OpenCode from your home folder, workspace folders and installed plugins; in this view you can create skills and rules and open, rename or delete files, and files installed by plugins can't be renamed or deleted.
- [Agent Tower Chat](docs/chat.md#open-a-conversation-in-the-sidebar): VS Code before 1.106 and Cursor put the chat sidebar here instead of in the secondary side bar.

Drag an icon to move it in the activity bar. VS Code remembers the order, and a new icon from an update can land above icons you moved.

### Secondary side bar

- [Agent Tower Chat](docs/chat.md#open-a-conversation-in-the-sidebar): shows one conversation from any of the four agents and works like a chat tab.

### Bottom panel

- [Conversations](docs/conversations-panel.md#the-conversations-view): a tab whose **Conversations** view lists running conversations and stopped ones with unfinished plan rows, with each one's plan questions and the rows it is working on.
- [Answer](docs/conversations-panel.md#answer-a-question): a view in the same **Conversations** tab, where you answer a question from a conversation's plan and see the answers sent to it, or read the conversation's brief on where it stands.
- [Supervisor](docs/supervisor.md): assign conversations to a supervisor and see who manages each one.
- [Scheduled tasks](docs/scheduled-tasks-manage.md#use-the-scheduled-tasks-view): this separate tab lists the prompts Agent Tower sends to your conversations on a schedule. The tab also lists [tasks that run a command](docs/scheduled-tasks-commands.md) instead of sending a prompt. A model can [ask for a command task](docs/scheduled-tasks-models.md#a-command-the-model-asks-for). The task runs only after you approve its script; when a task needs your review, Agent Tower includes it in the tab's badge count and [shows a notification](docs/scheduled-tasks-models.md#approve-or-reject-a-models-task) in the focused VS Code window. The tab's badge counts the runs whose results you have not seen, and each row starts with the task's number and shows how often it runs. To open a task's full run history, choose **Show All Runs** on its row. Turn off `agentTower.chat.scheduledTasks` to hide the tab.

An [alarm clock (⏰)](docs/scheduled-tasks-manage.md#conversations-with-an-alarm-clock) marks conversations that a scheduled task will send its prompt to or can wake with a command's result. It appears before the conversation title in the **Conversations** sidebar and at the start of the chat tab's title. In the **Conversations** panel, it appears at the end of the row. Select **Scheduled** in the sidebar's filter menu to list only those conversations.

### Status bar

- [Conversation count](docs/notifications.md#the-status-bar-count): counts the conversations that need you across all projects on this machine; click to focus the **Conversations** view in the bottom panel.
- [Token mode](docs/token-costs.md#choose-a-token-mode): shows the current token mode; click to choose another.
- [Reply streaming](docs/chat.md#settings): shows how replies stream; click to choose another value.

### View title bars and rows

- [Agent Tower - Conversations](docs/conversations.md): **Search Conversations**, **Choose the Agents Shown**, **New Session**, **New Group**, [**Show Conversation Dependencies**](docs/conversations.md#see-who-waits-on-whom), [**Show Global Conversations**](docs/conversations.md#see-every-conversation-on-this-machine); in its `...` menu, **Reopen Closed Conversation** and **Find Conversation by Title or ID...**
- [Work plan](docs/work-plan.md#open-the-plan-file): **Agent Tower: Show Conversations**, **Agent Tower: Refresh**, **Agent Tower: Open the Work Plan File**, [**Agent Tower: Archive Closed Rows**](docs/work-plan.md#archive-closed-rows), **Agent Tower: Write About This Row in Its Conversation**
- [Agent Tower Chat](docs/chat.md#open-a-conversation-in-the-sidebar): **Session History**, **New Session**, **Close the Sidebar's Conversation**
- [Agent Files](docs/agent-files.md): **New Skill**, **New Rule**, **Refresh**; on a row, **Reveal in Folder**, **Copy Path**, **Rename...** and **Delete**

### Editor area

- [Chat tabs](docs/chat.md): each conversation opens in an editor tab whose icon has the agent's colour and a dot that is green while it runs and red while it waits for you.
- [Dependency graph](docs/conversations.md#see-who-waits-on-whom): one tab per window that draws which conversations wait on which, and on you, in columns: the conversations that window shows in its tabs or sidebar in the middle, their supervisors and the ones waiting on them on the left, and the ones they manage or wait on on the right; drag its cards to arrange them. A chat page can show its [Agent map](docs/chat.md#agent-map) in place of the conversation. Click **Dependencies** on the right side of the map to open the graph with that conversation's card selected.
- [Global Conversations](docs/conversations.md#see-every-conversation-on-this-machine): one tab per window that lists every conversation a window on this machine shows or the background process runs, with its state and what it is doing now, grouped by project or by supervisor.
- [The day's tip](docs/chat.md#the-days-tip): on a new conversation's page, a line under the agent's name points out one Agent Tower feature, and **Learn more** opens that feature's section of Agent Tower's handbook.
- [Agent Tower button](docs/chat.md#commands), [temporary conversation button](docs/temporary-conversations.md#from-the-editor-title-bar) and [Codex button](docs/codex.md#start-a-codex-conversation) in the editor title bar
- [Chat tab menus](docs/chat.md#commands): **Rename Conversation**, **Fork Conversation**, **Archive Conversation**, **Mark as Unread**
- [Permission request diffs](docs/chat.md#answering-in-the-diff): **Accept Proposed Changes**, **Reject Proposed Changes**, **Allow Once**, **Allow in This Project** (**Allow All Edits** for Codex), **Deny**
- [Model menu](docs/chat.md#model-and-effort-of-new-conversations) on every chat page: **Set as default for new conversations**
- [Show Latest Changes](docs/claude.md#changed-files)
- [Resolve Merge Conflicts](docs/chat.md#commands)

### Right-click menus and the editor

- [Conversations row menu](docs/organize-conversations.md#the-row-menu): [**Stop...**](docs/organize-conversations.md#stop-a-conversation) stops a running conversation's turn and background work, and a Claude Code conversation's program, after a confirmation that lists what stops
- [Add to Conversation](docs/chat.md#commands)
- [Add to Codex Chat](docs/codex.md#commands) and **Add File to Codex Chat**
- [Fix with Agent Tower](docs/chat.md#commands)
- [Implement with Codex](docs/codex.md#start-a-codex-conversation)
- [Agent Tower: Add Cell to Chat](docs/chat.md#commands)
- [Chat page menu](docs/chat.md#selections-links-images-and-the-page-menu): **Quote Reply Text**, **Copy Link**, **Open in Integrated Browser**, **Reveal in Explorer View**, **Add to Group...**

### Elsewhere

- [Get started with Agent Tower](docs/getting-started.md#start-your-first-conversation) walkthrough on VS Code's **Welcome** page
- [Agent Tower output channel](docs/getting-started.md#check-that-it-works) in the **Output** panel
- [Agent Tower Chat output channel](docs/chat.md#commands) in the **Output** panel

## Handbook

- [Getting started](docs/getting-started.md): from installing to your first conversation
- [Install the agents](docs/install-agents.md): installing Claude Code, Codex, OpenCode and Antigravity, from Agent Tower or by hand, and signing each in
- [Coming from another extension](docs/migrate.md): Claude Code Plus, Codex Plus, OpenCode Agent Plus, or the Claude Code and Codex extensions
- [Chat pages](docs/chat.md): starting and opening conversations, attaching files and sketches, and the parts of the page all four agents share
- [Claude Code](docs/claude.md): where `claude` comes from, signing in, and what a Claude Code page adds
- [Codex](docs/codex.md): `codex app-server`, approvals and sandboxes, goals, and Codex Settings
- [Antigravity](docs/antigravity.md): starting Antigravity conversations, models and modes, messages sent during a turn, when `agy` runs, deleting conversations with `agy` 1.5.19 or later, its quota in Account & usage, and its settings, commands and limits
- [Set up Antigravity](docs/antigravity-setup.md): installing and updating `agy`, signing it in with a Google account or an API key, and its channels
- [Work plans and supervisors in Antigravity](docs/antigravity-work-plan.md): the work plan plugin, how the model keeps the plan, reviewing its hooks with `agy` 1.6.2 or later, and Antigravity supervisors
- [OpenCode](docs/opencode.md): installing OpenCode and connecting it to a model provider such as Amazon Bedrock
- [Conversations in the background](docs/background.md): why a turn keeps going when you close its tab, and resuming work after an update or machine restart
- [Conversations sidebar](docs/conversations.md): one list of this workspace's conversations, and how to find and open them
- [Organize conversations](docs/organize-conversations.md): pins, title colours, read marks and groups
- [Archive and delete conversations](docs/archive-and-delete.md): archiving, restoring, the list's automatic archiving after a set number of days without a message and later deletion of those conversations, and one notification per check that makes either change
- [Temporary conversations](docs/temporary-conversations.md): conversations deleted a few minutes after you close them
- [Resources](docs/resources.md): files, folders and worktrees a conversation registers, removed when you delete it, and the Resources view
- [Work plan](docs/work-plan.md): the Work plan view, its rows and their states
- [Plan bar](docs/plan-bar.md): the plan's row counts, questions and supervisor, above the message box
- [Conversations panel](docs/conversations-panel.md): questions from your plans, the Answer view where you reply to them, and each conversation's brief on where it stands
- [Notifications and the status bar](docs/notifications.md): which conversations need you, when VS Code notifies you and how to get system notifications while you work in another app
- [Messages between conversations](docs/messages.md): how a message arrives, who can be messaged, and the limit on messages between two conversations
- [Supervisor panel](docs/supervisor.md): letting one conversation look after others
- [Scheduled tasks](docs/scheduled-tasks.md): prompts sent to a conversation at set times, also while VS Code is closed
- [Manage scheduled tasks](docs/scheduled-tasks-manage.md): the Scheduled tasks view, a task's latest runs and its full run history, and the tasks on a conversation's chat page
- [How scheduled tasks run](docs/scheduled-tasks-runs.md): busy conversations, missed times, tasks that pause themselves, and where run records are kept
- [Run tasks while VS Code is closed](docs/scheduled-tasks-closed.md): the background process with no window open, and how macOS, Windows and Linux start it (Login Items, Task Scheduler or crontab)
- [Tasks that start a new conversation](docs/scheduled-tasks-new-conversations.md): a new conversation, ordinary or temporary, in a folder you choose on each run
- [Tasks a model asks for](docs/scheduled-tasks-models.md): approving or rejecting them
- [Tasks that run a command](docs/scheduled-tasks-commands.md): a command run at set times instead of a prompt, with its output kept in a log
- [Skill search](docs/skill-search.md): finding skills that the agent's own list leaves out
- [VS Code's request limit](docs/request-limit.md): why a webview tab can stay blank, and the fix
- [Settings and commands](docs/settings.md): every setting and command, with the chapter that explains it
- [Token costs](docs/token-costs.md): the token mode and what each feature adds to the agent's context
- [Known limits](docs/known-limits.md): VS Code windows on one machine, Restricted Mode, display languages, and what works only on Linux
- [Uninstall](docs/uninstall.md): the steps before you uninstall and the folders Agent Tower leaves behind
- [FAQ](docs/faq.md): common questions, such as why a conversation is missing
- [The protocol](docs/protocol.md): listing another extension's conversations in Agent Tower

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for building and testing the extension, including the window tests.

## License

Agent Tower uses the BSD 3-Clause license in [LICENSE](LICENSE).
