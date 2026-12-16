# Getting started

Agent Tower is an extension for VS Code and for editors that install extensions from Open VSX. It runs Claude Code, Codex and OpenCode conversations in its own [chat pages](chat.md). You can start a conversation from the Conversations sidebar and open its chat page as an editor tab or in the **Agent Tower Chat** view. Use the Work plan view to follow the plan of the conversation in front and the Conversations panel to answer questions from the plan.

## What you need

- VS Code 1.96 or later on Linux, macOS or Windows. A few features work only on Linux, such as finding the commands a conversation left running detached: see [Known limits](known-limits.md#only-on-linux).
- To use an agent, you need its program on the machine where Agent Tower runs: `claude` for Claude Code, `codex` for Codex, or OpenCode. Agent Tower does not install Claude Code or Codex, but it can download OpenCode 2.4.1 for you. See [Claude Code](claude.md), [Codex](codex.md) or [OpenCode](opencode.md#install-opencode) for where Agent Tower looks for each program.
- For the work plan, Python 3.7 or later on the machine where the agent runs. On Windows, Agent Tower can download a copy for you.
- If you use Remote-SSH, install Agent Tower on the remote machine. The extension and the agent programs it starts run there.

## Install

Install Agent Tower from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) or [Open VSX](https://open-vsx.org/extension/xnervwang/agent-tower). In a trusted workspace it starts its chat pages, and its [views](#what-you-see-after-installing) list conversations from those pages. In Restricted Mode the views show, and the chat pages wait until you trust the workspace.

You can also install Agent Tower from the command line with `code --install-extension xnervwang.agent-tower`.

To build a `.vsix` file, follow [the build instructions](../CONTRIBUTING.md).

## What you see after installing

Agent Tower adds two activity bar icons, two tabs in the bottom panel, three status bar entries and the **Agent Tower Chat** view.

![The Agent Tower sidebar, a Claude Code conversation with its plan bar, and the Conversations panel](../images/shots/overview.png)

| Where | What | Chapter |
| --- | --- | --- |
| Activity bar | **Agent Tower - Conversations**: the conversations of every agent in one list | [Conversations sidebar](conversations.md) |
| Activity bar | **Agent Tower**: the Work plan view, with the plan of the conversation in front, the one you last brought to the front in a tab or an agent's sidebar | [Work plan](work-plan.md) |
| Bottom panel | The **Conversations** tab, with the Conversations and Answer views | [Conversations panel](conversations-panel.md) |
| Bottom panel | The **Supervisor** tab, where you choose the conversations a supervisor manages | [Supervisor panel](supervisor.md) |
| Status bar | `Conversations 2` (running conversations), or `1 conversation needs you` | [Notifications and the status bar](notifications.md) |
| Status bar | The token mode, for example `All` | [Token costs](token-costs.md) |
| Status bar | **Agent Tower**, which runs **Open**: back to the chat tab you used last, or to the chat sidebar while `agentTower.chat.preferredLocation` is `sidebar` | [Chat pages](chat.md#commands) |
| Secondary side bar | **Agent Tower Chat**: one conversation's chat page at a time. In VS Code before 1.106 and in Cursor, it has an activity bar icon of its own | [Chat pages](chat.md#open-a-conversation-in-the-sidebar) |
| Above the message box of each chat page | The plan bar | [Plan bar](plan-bar.md) |

On first start, you may see two or three notices. One asks you to [choose a token mode](token-costs.md#the-first-time). The other asks whether to [raise VS Code's request limit](request-limit.md). If you used the extensions Agent Tower replaces, a third says what it [copied from them](migrate.md#what-agent-tower-copies).

## Coming from another extension

If you used Claude Code Plus, Codex Plus, OpenCode Agent Plus or Agent Plus, or the Claude Code or Codex extension, see [Coming from another extension](migrate.md).

## Start your first conversation

Use the New bar in the **Conversations** sidebar to [start a conversation](conversations.md#start-a-conversation) in a tab or in the sidebar. You can also run **Agent Tower: New Conversation** from the Command Palette. The agent it starts depends on [`agentTower.chat.model` and `agentTower.chat.engine`](chat.md#start-a-conversation). The [**Work plan** view](work-plan.md) shows each row in the active conversation's plan with the row's state, such as doing, waiting or done.

Run **Agent Tower: Open Walkthrough** to open **Get started with Agent Tower**, or open it from Walkthroughs on VS Code's Welcome page. The four steps are **Your AI coding partners**, **Start a conversation**, **Chat with the agent** and **Find your conversations**. To start a conversation from an editor, press Ctrl+Esc (Cmd+Esc on macOS, Alt+Y on Windows).

![The first step of the walkthrough Get started with Agent Tower](../images/shots/walkthrough.png)

If the plan asks you a question, you can [answer it in the **Conversations** panel](conversations-panel.md#answer-a-question). The [status bar count](notifications.md) shows how many conversations need you.

## Check that it works

Run **Agent Tower: Show Status** to see the report in the **Agent Tower** output channel:

- Agent Tower's version, and the protocol versions it accepts from extensions that list their conversations in it
- VS Code's trust status for the workspace
- Those extensions and their versions, or `none`
- Token mode and what it adds to the agent's context, with a line for Codex conversations that names whose work plan plugin they have
- Paths to the folders where windows pass answers and messages to each other
- Conversation in front
- Each registered agent, with the extension that registers it and where its plans are
- Project shown in the **Conversations** sidebar, and whether the sidebar archives and deletes conversations on its own in this window
- For Claude Code: the claude program, where it was found, and whether its version is the one Agent Tower was checked with, a newer one or one to update
- For Codex: the codex program, each channel's app-server, the work plan plugin in each `CODEX_HOME`, wake-ups and commands left running, then who looks after the work plan plugin, what to fix first, the Python for its hooks and the plans folder ([Codex](codex.md))

## Updates

VS Code updates Agent Tower like any other extension.

Your window keeps running the version of Agent Tower it starts with until you reload it. In a trusted workspace, if your window still runs an older version of Agent Tower, you see this notice once for each newer version installed, with a **Reload Window** button: `Agent Tower <new> is installed. Reload the window once to start it; until then this window runs <old>.`

If an extension needs a newer Agent Tower to list its agent's conversations, you see the warning `<extension> needs a newer Agent Tower: ... Its conversations stay out of the work plan views until Agent Tower is updated.` Select **Update Agent Tower** to install the newest release from the Visual Studio Marketplace (Open VSX in other editors). If the button cannot install the release, it opens the Agent Tower page and gives you the reason.

## See also

- [Known limits](known-limits.md)
- [Uninstall](uninstall.md)
- [FAQ](faq.md)
