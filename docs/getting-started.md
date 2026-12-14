# Getting started

Agent Tower gives you a work plan, conversation lists and notifications in Claude Code Plus, Codex Plus and OpenCode Agent Plus. You can run OpenCode, Claude Code and Codex conversations in Agent Tower's own [chat pages](chat.md), which open as editor tabs or in the sidebar.

## What you need

- VS Code 1.96 or later on Linux, macOS or Windows.
- At least one of [Claude Code Plus](https://marketplace.visualstudio.com/items?itemName=xnervwang.claude-code-plus), [Codex Plus](https://marketplace.visualstudio.com/items?itemName=xnervwang.codex-plus) or [OpenCode Agent Plus](https://marketplace.visualstudio.com/items?itemName=xnervwang.opencode-agent-plus), with its agent (Claude Code, Codex or OpenCode). To use only the chat pages, you need Agent Tower and the agent's program (OpenCode, `claude` or `codex`), without the matching Plus extension.
- If you use Remote-SSH, install Agent Tower on the remote machine, and the extension that uses it if you have one. They run there.

## Install

Install one of the three extensions above from the Visual Studio Marketplace or Open VSX. VS Code installs Agent Tower with it.

Agent Tower also has its own pages on the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) and [Open VSX](https://open-vsx.org/extension/xnervwang/agent-tower). If you install Agent Tower on its own, it starts its chat pages in a trusted workspace, and its [views](#what-you-see-after-installing) list conversations from those pages. In Restricted Mode the views show, and the chat pages wait until you trust the workspace.

If you install from `.vsix` files, start with Agent Tower, then the extension that uses it. To build a `.vsix` file, follow [the build instructions](../CONTRIBUTING.md).

## What you see after installing

Agent Tower adds two activity bar icons, a tab in the bottom panel and two status bar entries.

| Where | What | Chapter |
| --- | --- | --- |
| Activity bar | **Agent Tower - Conversations**: the conversations of every agent in one list | [Conversations sidebar](conversations.md) |
| Activity bar | **Agent Tower**: the Work plan view, with the plan of the conversation in front, the one you last brought to the front in a tab or an agent's sidebar | [Work plan](work-plan.md) |
| Bottom panel | The **Conversations** tab, with the Conversations and Answer views | [Conversations panel](conversations-panel.md) |
| Status bar | `Conversations 2` (running conversations), or `1 conversation needs you` | [Notifications and the status bar](notifications.md) |
| Status bar | The token mode, for example `All` | [Token costs](token-costs.md) |
| Above each agent's message box | The plan bar, drawn by that agent's extension | [Plan bar](plan-bar.md) |

On first start, you may see two notices. One asks you to [choose a token mode](token-costs.md#the-first-time). The other asks whether to [raise VS Code's request limit](request-limit.md).

## Start your first conversation

Use the New bar in the **Conversations** sidebar to [start a conversation](conversations.md#start-a-conversation) in a tab or in the sidebar. When the agent has work to record, it writes a plan you can follow in the [**Work plan** view](work-plan.md).

If the plan asks you a question, you can [answer it in the **Conversations** panel](conversations-panel.md#answer-a-question). The [status bar count](notifications.md) shows how many conversations need you.

## Check that it works

Run **Agent Tower: Show Status** to see the report in the **Agent Tower** output channel:

- Agent Tower version and the protocol version it uses with the extensions that use it
- VS Code's trust status for the workspace
- Extensions that use Agent Tower and their versions
- Token mode and what it adds to the agent's context, with a line for Codex conversations that names whose work plan plugin they have
- Paths to the folders where windows pass answers and messages to each other
- Conversation in front
- Each registered agent, with the extension that registers it and where its plans are
- Project shown in the **Conversations** sidebar, and whether the sidebar archives and deletes conversations on its own in this window
- For Codex: the codex program, each channel's app-server, the work plan plugin in each `CODEX_HOME`, wake-ups and commands left running, then who looks after the work plan plugin, what to fix first, the Python for its hooks and the plans folder


## Updates

VS Code updates Agent Tower like any other extension. Agent Tower stays at the same version when you update Claude Code Plus, Codex Plus or OpenCode Agent Plus.

Your window keeps running the version of Agent Tower it starts with until you reload it. In a trusted workspace, if your window still runs an older version of Agent Tower, you see this notice once for each newer version installed, with a **Reload Window** button: `Agent Tower <new> is installed. Reload the window once to start it; until then this window runs <old>.`

If an extension needs a newer version, you see the warning `<extension> needs a newer Agent Tower: ... Its conversations stay out of the work plan views until Agent Tower is updated.` Select **Update Agent Tower** to install the newest release from the Visual Studio Marketplace (Open VSX in other editors). If the button cannot install the release, it opens the Agent Tower page and gives you the reason.

## See also

- [Known limits](known-limits.md)
- [Uninstall](uninstall.md)
- [FAQ](faq.md)
