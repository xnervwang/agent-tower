# Getting started

Agent Tower is an extension for VS Code and for editors that install extensions from Open VSX. It runs Claude Code, Codex and OpenCode conversations in its own [chat pages](chat.md). You can start a conversation from the Conversations sidebar and open its chat page as an editor tab or in the sidebar. Use the Work plan view to follow the plan of the conversation in front and the Conversations panel to answer questions from the plan.

## What you need

- VS Code 1.96 or later on Linux, macOS or Windows. A few features work only on Linux, such as finding the commands a conversation left running detached: see [Known limits](known-limits.md#only-on-linux).
- The program of each agent you use: OpenCode, `claude` or `codex`.
- For the work plan, Python 3.7 or later on the machine where the agent runs. On Windows, Agent Tower can download a copy for you.
- If you use Remote-SSH, install Agent Tower on the remote machine, and the extension that uses it if you have one. They run there.

## Install

Install Agent Tower from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) or [Open VSX](https://open-vsx.org/extension/xnervwang/agent-tower). In a trusted workspace it starts its chat pages, and its [views](#what-you-see-after-installing) list conversations from those pages. In Restricted Mode the views show, and the chat pages wait until you trust the workspace.

You can also install Agent Tower from the command line with `code --install-extension xnervwang.agent-tower`.

If you install from `.vsix` files, start with Agent Tower, then the extension that uses it. To build a `.vsix` file, follow [the build instructions](../CONTRIBUTING.md).

## What you see after installing

Agent Tower adds two activity bar icons, two tabs in the bottom panel and two status bar entries.

| Where | What | Chapter |
| --- | --- | --- |
| Activity bar | **Agent Tower - Conversations**: the conversations of every agent in one list | [Conversations sidebar](conversations.md) |
| Activity bar | **Agent Tower**: the Work plan view, with the plan of the conversation in front, the one you last brought to the front in a tab or an agent's sidebar | [Work plan](work-plan.md) |
| Bottom panel | The **Conversations** tab, with the Conversations and Answer views | [Conversations panel](conversations-panel.md) |
| Bottom panel | The **Supervisor** tab, where you choose the conversations a supervisor manages | [Supervisor panel](supervisor.md) |
| Status bar | `Conversations 2` (running conversations), or `1 conversation needs you` | [Notifications and the status bar](notifications.md) |
| Status bar | The token mode, for example `All` | [Token costs](token-costs.md) |
| Above the message box of each chat page | The plan bar | [Plan bar](plan-bar.md) |

On first start, you may see two notices. One asks you to [choose a token mode](token-costs.md#the-first-time). The other asks whether to [raise VS Code's request limit](request-limit.md).

Agent Tower replaces Claude Code Plus, Codex Plus, OpenCode Agent Plus and the extension they depend on. If any of them is installed and enabled where Agent Tower runs, a warning names them. It says a second conversation list beside Agent Tower's in the activity bar opens conversations in the Claude Code and Codex panels instead of Agent Tower.

- **Uninstall Them** (**Uninstall It** for one) uninstalls them, with the extension they depend on last. A notice confirms removal and offers **Reload Window**. They keep running until you reload. If removal fails, you see VS Code's reason and **Show in Extensions**, which lists the extension in the Extensions view.
- **Don't Show Again** stops this profile's warning for those extensions, but if another of them is installed later, you are warned again.

Each window warns once; dismiss it without choosing and the next window warns again. Agent Tower sees only extensions that run where it runs, which over Remote-SSH is the remote machine. It skips versions of Claude Code Plus or Codex Plus that list Agent Tower as a dependency.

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
- For Claude Code: the claude program, where it was found, and whether its version is the one Agent Tower was checked with, a newer one or one to update
- For Codex: the codex program, each channel's app-server, the work plan plugin in each `CODEX_HOME`, wake-ups and commands left running, then who looks after the work plan plugin, what to fix first, the Python for its hooks and the plans folder


## Updates

VS Code updates Agent Tower like any other extension.

Your window keeps running the version of Agent Tower it starts with until you reload it. In a trusted workspace, if your window still runs an older version of Agent Tower, you see this notice once for each newer version installed, with a **Reload Window** button: `Agent Tower <new> is installed. Reload the window once to start it; until then this window runs <old>.`

If an extension needs a newer version, you see the warning `<extension> needs a newer Agent Tower: ... Its conversations stay out of the work plan views until Agent Tower is updated.` Select **Update Agent Tower** to install the newest release from the Visual Studio Marketplace (Open VSX in other editors). If the button cannot install the release, it opens the Agent Tower page and gives you the reason.

## See also

- [Known limits](known-limits.md)
- [Uninstall](uninstall.md)
- [FAQ](faq.md)
