# Getting started

With Agent Tower, you can chat with Claude Code, Codex, Antigravity and OpenCode in VS Code. One sidebar lists your conversations with all four agents.

## What you need

- VS Code 1.96 or later on Linux, macOS or Windows. A few features work only on Linux, such as finding the commands a conversation left running detached: see [Known limits](known-limits.md#only-on-linux).
- Each agent's program on the machine where Agent Tower runs. If Agent Tower can't find one, it offers to install it. **Agent Tower: Install an Agent…** shows which are installed. See [Install the agents](install-agents.md).
- With Remote-SSH, install Agent Tower on the remote machine, where the agents run.

## Install

Install Agent Tower from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) or [Open VSX](https://open-vsx.org/extension/xnervwang/agent-tower), or run `code --install-extension xnervwang.agent-tower` from the command line. If you used one of the extensions Agent Tower replaces, read [Coming from another extension](migrate.md). In a workspace in [Restricted Mode](known-limits.md#restricted-mode), Agent Tower's chat pages start only after you trust the workspace.

The first time you send a message from one of Agent Tower's chat pages, a card above the message box asks you to [choose a token mode](token-costs.md#the-first-time). Your message goes through right away, and you can choose later. You may also see a prompt asking whether to [raise VS Code's request limit](request-limit.md).

## What you see after installing

![A Claude Code supervisor whose tab icon shows a gold crown, and the Supervisor panel below listing the supervisor's 11 conversations by agent, some working and some waiting for you](../images/shots/overview.png)

| Where | What | Chapter |
| --- | --- | --- |
| Activity bar | **Agent Tower - Conversations** | [Conversations sidebar](conversations.md) |
| Activity bar | **Agent Tower** | [Work plan](work-plan.md), [Agent Files](agent-files.md) |
| Bottom panel | **Conversations** | [Conversations panel](conversations-panel.md) |
| Bottom panel | **Supervisor** | [Supervisor panel](supervisor.md) |
| Bottom panel | **Scheduled tasks** | [Scheduled tasks](scheduled-tasks.md) |
| Status bar | The conversation count and the token mode | [Notifications and the status bar](notifications.md), [Token costs](token-costs.md) |
| Secondary side bar | **Agent Tower Chat** | [Open a conversation in the sidebar](chat.md#open-a-conversation-in-the-sidebar) |

## Start your first conversation

Open the **Conversations** sidebar from the activity bar; the icon in the **New** bar at the top shows the selected agent, and you can click it to pick another. Click **New in tab** or **New in sidebar**. Type your message in the box at the bottom of the chat page and press Enter to send it. If you haven't installed any agent yet, the icon is a white letter on a grey square: run **Agent Tower: Install an Agent…** from the Command Palette to choose one to install (see [Install the agents](install-agents.md#let-agent-tower-install-it)).

When the conversation's work plan has a question for you, [answer it](conversations-panel.md#answer-a-question) in the **Conversations** tab, one of the three tabs in the bottom panel.

To open **Get started with Agent Tower**, select the walkthrough from **Walkthroughs** on VS Code's **Welcome** page.

![The first step of the walkthrough Get started with Agent Tower](../images/shots/walkthrough.png)

## Check that it works

Run **Agent Tower: Show Status**. The **Agent Tower** output channel shows which `claude`, `codex` and `agy` programs it found.

For OpenCode, run **Agent Tower: Test OpenCode Connection** instead.

## Updates

VS Code updates Agent Tower as it updates any other extension, but each window keeps running the version it started with. Select **Reload Window** in the notice to start the new version.

## See also

- [Known limits](known-limits.md)
- [Uninstall](uninstall.md)
- [FAQ](faq.md)
