# Getting started

This chapter takes you from installing Agent Tower to your first conversation with a coding agent.

## What you need

- VS Code 1.96 or later on Linux, macOS or Windows. A few features work only on Linux, such as finding the commands a conversation left running detached: see [Known limits](known-limits.md#only-on-linux).
- On the machine where Agent Tower runs, it looks for `claude` for [Claude Code](claude.md), `codex` for [Codex](codex.md) or `opencode` for OpenCode (see [Install OpenCode](opencode.md#install-opencode)). You need the program for each agent you use; Agent Tower does not install Claude Code or Codex, but it can download OpenCode 2.4.1 for you.
- The work plan needs Python 3.7 or later on the machine where the agent runs. On Windows, Agent Tower offers to download Python from python.org if it can't find Python; you can also run **Download Python for Work Plans**.
- If you use Remote-SSH, install Agent Tower on the remote machine. Agent Tower and the agent programs it starts run there.

## Install

Install Agent Tower from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) or [Open VSX](https://open-vsx.org/extension/xnervwang/agent-tower). To install it from the command line, run `code --install-extension xnervwang.agent-tower`. To build a `.vsix` file yourself, follow [the build instructions](../CONTRIBUTING.md).

In a trusted workspace, Agent Tower starts its chat pages and its [views](#what-you-see-after-installing) list your conversations. In Restricted Mode, the views appear, but the chat pages start only when you trust the workspace.

If you used Claude Code Plus, Codex Plus, OpenCode Agent Plus or Agent Plus, or the Claude Code or Codex extension, see [Coming from another extension](migrate.md).

## What you see after installing

Agent Tower adds icons to the activity bar, two tabs in the bottom panel, entries in the status bar and the **Agent Tower Chat** view in the secondary side bar.

![The Agent Tower sidebar, a Claude Code conversation with its plan bar, and the Conversations panel](../images/shots/overview.png)

| Where | What | Chapter |
| --- | --- | --- |
| Activity bar | **Agent Tower - Conversations**, with every agent's conversations in one list | [Conversations sidebar](conversations.md) |
| Activity bar | **Agent Tower**, with the Work plan view showing the plan of the conversation in front | [Work plan](work-plan.md) |
| Bottom panel | The **Conversations** tab, with the Conversations and Answer views | [Conversations panel](conversations-panel.md) |
| Bottom panel | The **Supervisor** tab, where you choose the conversations a supervisor manages | [Supervisor panel](supervisor.md) |
| Status bar | `Conversations 2`, the number of running conversations, or `1 conversation needs you` | [Notifications and the status bar](notifications.md) |
| Status bar | The token mode, for example `All` | [Token costs](token-costs.md) |
| Status bar | **Agent Tower**, which takes you back to the chat you used last | [Chat pages](chat.md#commands) |
| Secondary side bar | **Agent Tower Chat**, which shows one conversation's chat page at a time. In VS Code before 1.106 and in Cursor, it has an activity bar icon of its own | [Open a conversation in the sidebar](chat.md#open-a-conversation-in-the-sidebar) |
| Above the message box | The plan bar | [Plan bar](plan-bar.md) |

The first time Agent Tower starts, you may see up to three notices. One asks you to [choose a token mode](token-costs.md#the-first-time), and another asks whether to [raise VS Code's request limit](request-limit.md). If you used the extensions Agent Tower replaces, a third notice tells you what it [copied from them](migrate.md#what-agent-tower-copies).

## Start your first conversation

Use the [**New** bar](conversations.md#start-a-conversation) at the top of the **Conversations** sidebar to start one in a tab or in the sidebar. You can also run **Agent Tower: New Conversation** from the **Command Palette**. The `agentTower.chat.model` and `agentTower.chat.engine` settings control [how New Conversation picks the agent](chat.md#start-a-conversation). Type your message in the message box at the bottom of the chat page and press Enter to send it.

In an editor, press Ctrl+Esc (Cmd+Esc on macOS, Alt+Y on Windows) to run **Focus the Message Box**, which moves you to the message box in the chat tab you used last. The shortcut starts a new conversation if no chat tab is open, and the chat includes a reference to any lines you selected in the file.

Open **Get started with Agent Tower** by running **Agent Tower: Open Walkthrough** or by selecting it from **Walkthroughs** on VS Code's **Welcome** page.

![The first step of the walkthrough Get started with Agent Tower](../images/shots/walkthrough.png)

While the agent works, the [**Work plan** view](work-plan.md) shows each row of the conversation's plan and its state, such as doing, waiting or done. If the plan asks you a question, you [answer it in the **Conversations** panel](conversations-panel.md#answer-a-question), and the [status bar count](notifications.md) shows how many conversations need you.

## Check that it works

Run **Agent Tower: Show Status** to open the **Agent Tower** output channel and see the report:

- For Claude Code and Codex, which program Agent Tower found, where it found it, and whether the installed version matches the version Agent Tower was tested with, is newer, or needs an update
- Agent Tower's version and the protocol versions it accepts from other extensions
- Whether the workspace is trusted
- Other extensions that list their conversations in Agent Tower, or `none`
- The token mode and what it adds to the agent's context
- The folders where windows pass answers and messages to each other
- The conversation in front
- Each registered agent, the extension that registers it and where its plans are
- The project shown in the **Conversations** sidebar

The Codex lines also cover its app-server and work plan plugin. See [Codex](codex.md). The report has no lines for OpenCode; run **Test OpenCode Connection** to check whether OpenCode is installed and how many models it lists (see [Check the connection](opencode.md#check-the-connection)).

## Updates

VS Code updates Agent Tower the same way it updates other extensions. Each window keeps running the version it started with until you reload it.

In a trusted workspace, a window running an older version shows this notice once for each newer version installed: `Agent Tower <new> is installed. Reload the window once to start it; until then this window runs <old>.` Select **Reload Window** to start using the new version.

If another extension lists its conversations in Agent Tower and needs a newer version, you see the warning `<extension> needs a newer Agent Tower: ...`. Its conversations stay out of the work plan views until you update Agent Tower. Select **Update Agent Tower** to install the newest release from the Visual Studio Marketplace, or from Open VSX in other editors. If the update cannot install the release, it opens the Agent Tower page and tells you why.

## See also

- [Known limits](known-limits.md)
- [Uninstall](uninstall.md)
- [FAQ](faq.md)
