# Agent Tower

When you watch each agent conversation yourself, answer its questions and approve its tool calls, you can keep about three to five conversations going at once. With Agent Tower, you run dozens: hand out tasks and spend your day talking to one supervisor that brings you only what needs your decision. A Claude Code, Codex or OpenCode conversation can supervise conversations of all three agents, and together the three agents give you access to dozens of models. Conversations on the same machine can work on a job together by sending questions, answers and results across agents and models.

![A Claude Code supervisor conversation and the eleven Claude Code, Codex and OpenCode conversations it manages in the Supervisor panel](images/shots/overview.png)

Agent Tower runs conversations in its own background process, so they keep working when you close a tab or quit VS Code; pending questions and tool approvals wait for you.

Each conversation tracks its tasks and their status in a plan. Agent Tower collects questions from every conversation's plan in the workspace so you can answer them in one place without opening the conversations. The supervisor reads the plan and latest reply of each conversation it manages and gets a notice from Agent Tower when a conversation needs you or stops with a task still in progress.

## Install

Install Agent Tower from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) or [Open VSX](https://open-vsx.org/extension/xnervwang/agent-tower) for VS Code 1.96 or later on Linux, macOS or Windows. With Remote-SSH, install it on the remote machine where the agents run.

Wherever you run the agents, work plans and supervisors need Python 3.7 or later. Install `claude` for Claude Code or `codex` for Codex; if Agent Tower cannot find OpenCode, it offers to download OpenCode 2.4.1 (see [what you need](docs/getting-started.md#what-you-need)). Agent Tower sets up its work plan plugin in all three agents. The first time it starts, you choose a token mode to control how much text the plugin adds to the agent's context.

Click **Agent Tower - Conversations** in the activity bar, then **New in tab** or **New in sidebar** in the **New** bar at the top of the conversation list to start a conversation. To make it a supervisor, keep it in front, open **Supervisor** in VS Code's bottom panel and tick the conversations it should manage.

## What it adds to VS Code

### Activity bar

- [Agent Tower - Conversations](docs/conversations.md): The box-over-two-boxes icon opens **Agent Tower - Conversations** and counts this workspace's conversations waiting for you. The view lists this workspace's Claude Code, Codex and OpenCode conversations, with **New in tab** and **New in sidebar** in the **New** bar at the top.
- [Work plan](docs/work-plan.md#open-the-work-plan-view): The **Agent Tower** icon opens **Work plan** for the conversation you last brought forward in a tab or in the **Agent Tower Chat** sidebar (see Secondary side bar). The icon's badge counts the tasks in that plan still to do or under discussion; to hide the view, turn off `agentTower.workPlanView` (on by default).
- [Agent Tower Chat](docs/chat.md#open-a-conversation-in-the-sidebar): Only VS Code versions before 1.106 and Cursor have an activity bar icon for the **Agent Tower Chat** view described under Secondary side bar.

### Secondary side bar

- [Agent Tower Chat](docs/chat.md#open-a-conversation-in-the-sidebar): **Agent Tower Chat** shows one conversation at a time from any of the three agents and works like a chat tab. It is in the secondary side bar in VS Code 1.106 and later, except Cursor.

### Bottom panel

- [Conversations](docs/conversations-panel.md#the-conversations-view): The **Conversations** tab shows **Conversations** and **Answer** side by side, and its badge matches the status bar count when conversations need you. Turn off `agentTower.conversationsView` to hide both views. **Conversations** lists this workspace's running conversations and stopped conversations with unfinished plan rows, showing each conversation's plan questions, the rows it is working on and an **Agent Tower: Go to the Conversation** arrow.
- [Answer](docs/conversations-panel.md#answer-a-question): Answer a question from a conversation's plan or read the conversation's brief on where it stands.
- [Supervisor](docs/supervisor.md): The **Supervisor** tab appears only in a trusted workspace. Its single view, **Supervisor**, lets you assign conversations to a supervisor and see who manages each one.

### View title bars and rows

- [Agent Tower - Conversations](docs/conversations.md): The title bar has **Search Conversations**, **Choose the Agents Shown**, **New Session** (the + button that starts a conversation) and **New Group**. Open the **...** menu for **Reopen Closed Conversation** and **Find Conversation by Title or ID...**.
- [Work plan](docs/work-plan.md#open-the-plan-file): **Agent Tower: Show Conversations** opens **Conversations** in the bottom panel; the other title bar buttons are **Agent Tower: Refresh** and **Agent Tower: Open the Work Plan File**, which is also in each row's right-click menu. The pen button, **Agent Tower: Write About This Row in Its Conversation**, inserts `About row <N> (<title>): ` into the conversation's message box without sending it and appears on each row in a trusted workspace once the conversation in front has started.
- [Agent Tower Chat](docs/chat.md#open-a-conversation-in-the-sidebar): **Session History** (**Hide Session History** while its list of conversations is open) and **New Session** (+) appear in the title bar except on Codex's sign-in page. **Close the Sidebar's Conversation** appears when the view holds a conversation and is at least 400 pixels wide.

### Status bar

- [Conversation count](docs/notifications.md#the-status-bar-count): The count reads "N conversations need you" across all projects on this machine, or "Conversations M" for this workspace's running conversations when none need you. Hover to list the conversations that need you or click to focus **Conversations**; with `agentTower.conversationsView` off, the count appears only when a conversation needs you, and clicking opens a list of them.
- [Token mode](docs/token-costs.md#choose-a-token-mode): The dashboard icon shows the current token mode: `Interface`, `Essential`, `All` or `Custom`. The tooltip lists what the mode adds to the agent's context; clicking the entry opens the list of modes.
- [Agent Tower](docs/chat.md#commands): In a trusted workspace, the speech-bubble entry labelled **Agent Tower** runs **Open**. When `agentTower.chat.preferredLocation` is `sidebar`, **Open** shows the chat sidebar; otherwise it brings the last-used chat tab to the front or starts a conversation in a tab if no chat tab is open.

### Editor area

- [Chat tabs](docs/chat.md): Each conversation opens in an editor tab with Agent Tower's three-block icon in the agent's colour: orange for Claude Code, green for Codex and blue for OpenCode. A dot at the icon's top right is green while the conversation runs and red while it waits for you.
- [Agent Tower button](docs/chat.md#commands): The **Agent Tower** button (three panels joined by lines) appears in every editor's title bar in a trusted workspace and runs **Open**, like the status bar entry. Set `agentTower.chat.tabBarButton` (default `tab`) to `sidebar` to run **Open the Chat Sidebar** or to `off` to remove the button.
- [Codex button](docs/codex.md#start-a-codex-conversation): Once Agent Tower finds the Codex program, its logo button can appear beside **Agent Tower**: with `agentTower.chat.tabBarButton` set to `tab`, the button runs **New Codex Conversation in a Tab** and appears only when the **New** bar does not already show Codex's logo. With `sidebar`, the button runs **Agent Tower: Open Codex Sidebar**; `off` hides it.
- [Chat tab menus](docs/chat.md#commands): On a chat tab, the editor title bar's **...** menu has **Rename Conversation**, **Fork Conversation** and **Archive Conversation**; the tab's right-click menu has those three commands and **Mark as Unread**. Rename and fork appear only when the conversation's agent supports them.
- [Permission request diffs](docs/chat.md#answering-in-the-diff): A Claude Code request's diff has **Accept Proposed Changes** and **Reject Proposed Changes** in the title bar, **Accept this change** and **Reject this change** on each change's bar, and **Accept Change at Cursor** and **Reject Change at Cursor** in the editor's right-click menu. When Codex or OpenCode asks to edit a file, the diff's title bar offers **Allow Once**, **Allow in This Project** and **Deny**.
- [Show Latest Changes](docs/claude.md#changed-files): Click the +N −M count on a Claude Code conversation's page or run **Review Session Changes** to open the multi-file diff `Changes: <title>`. **Show Latest Changes** in its title bar reopens the changes as they are now.
- [Resolve Merge Conflicts](docs/chat.md#commands): Outside diff and merge editors, a conflicted file's title bar has this command; the **Merge Changes** group in **Source Control** has it as a button and in its right-click menu. It puts "Resolve the merge conflicts in" and the conflicted files into the last-used chat tab's message box without sending them.

### Right-click menus and the editor

- [Add to Conversation](docs/chat.md#commands): Right-click in the editor or on a file in **Explorer** or **Source Control** to find this command. It inserts a file reference into the last-used chat tab's message box and includes the selected lines only when you use it from the editor.
- [Add to Codex Chat](docs/codex.md#commands): When the last-used chat page is a Codex conversation, **Add to Codex Chat** replaces **Add to Conversation** in the editor's right-click menu and puts a card containing the selected lines or the line at the cursor into that page's message box. To add the whole file as a card, choose **Add File to Codex Chat** from a file tab's right-click menu.
- [Fix with Agent Tower](docs/chat.md#commands): Choose this command from the quick fixes for an error or warning, or from a failed test message, to put the problem into the last-used chat tab's message box without sending it. Turn off `agentTower.chat.showFixActions` (on by default) to hide the command.
- [Implement with Codex](docs/codex.md#start-a-codex-conversation): Once Agent Tower finds the Codex program, **Implement with Codex** appears above each TODO comment and starts a Codex conversation in the sidebar to implement the TODO and remove the comment. The link is visible by default unless you turn off `agentTower.chat.codex.commentCodeLens`.
- [Agent Tower: Add Cell to Chat](docs/chat.md#commands): Use this command in a notebook cell's title bar to put a notebook reference into the last-used chat tab's message box and the cell's source and output into a card above the message box.
- [Chat page menu](docs/chat.md#selections-links-images-and-the-page-menu): Right-click selected reply text to choose **Quote Reply Text**. Web links and file links both offer **Copy Link** on right-click; web links also offer **Open in Integrated Browser** and file links offer **Reveal in Explorer View**. The page's right-click menu also has **Add to Group...** (**Add Session Tab to Group** on Claude Code and OpenCode pages) to put the conversation in a group in the **Agent Tower - Conversations** list.

### Elsewhere

- [Get started with Agent Tower](docs/getting-started.md#start-your-first-conversation): VS Code's **Welcome** page lists this walkthrough under **Walkthroughs**; **Agent Tower: Open Walkthrough** also opens it.
- [Agent Tower output channel](docs/getting-started.md#check-that-it-works): **Agent Tower: Show Status** writes which `claude` and `codex` programs it found to the **Agent Tower** channel in the **Output** panel.
- [Agent Tower Chat output channel](docs/chat.md#commands): **Show Logs** opens the **Agent Tower Chat** channel in the **Output** panel, where you can read what Agent Tower's background process and the agents' programs logged.

## Handbook

- [Getting started](docs/getting-started.md): from installing to your first conversation
- [Coming from another extension](docs/migrate.md): Claude Code Plus, Codex Plus, OpenCode Agent Plus, or the Claude Code and Codex extensions
- [Chat pages](docs/chat.md): starting and opening conversations, attaching files and sketches, and the parts of the page all three agents share
- [Claude Code](docs/claude.md): where `claude` comes from, signing in, and what a Claude Code page adds
- [Codex](docs/codex.md): `codex app-server`, approvals and sandboxes, goals, and Codex Settings
- [OpenCode](docs/opencode.md): installing OpenCode and connecting it to a model provider such as Amazon Bedrock
- [Conversations in the background](docs/background.md): why a turn keeps going when you close its tab
- [Conversations sidebar](docs/conversations.md): one list of this workspace's conversations, and how to find and open them
- [Organize conversations](docs/organize-conversations.md): pins, title colours, read marks and groups
- [Archive and delete conversations](docs/archive-and-delete.md): archiving, restoring, and how conversations without a message for some days are archived and later deleted on their own
- [Temporary conversations](docs/temporary-conversations.md): conversations deleted a few minutes after you close them
- [Work plan](docs/work-plan.md): the Work plan view, its rows and their states
- [Plan bar](docs/plan-bar.md): the plan's row counts, questions and supervisor, above the message box
- [Conversations panel](docs/conversations-panel.md): questions from your plans, the Answer view where you reply to them, and each conversation's brief on where it stands
- [Notifications and the status bar](docs/notifications.md): when Agent Tower tells you a conversation needs you
- [Messages between conversations](docs/messages.md): how a message arrives, who can be messaged, and the limit on messages between two conversations
- [Supervisor panel](docs/supervisor.md): letting one conversation look after others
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
