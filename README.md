# Agent Tower

Agent Tower is a VS Code extension that lets you open chat pages for Claude Code, Codex and OpenCode in editor tabs or in the **Agent Tower Chat** view in the sidebar. The name comes from an airport's control tower: you direct conversations for all three agents from one place. You create conversations in Agent Tower, and it runs and stops their agents. One conversation can [supervise](docs/supervisor.md) the others you choose.

![The Agent Tower sidebar, a Claude Code conversation with its plan bar, and the Conversations panel](images/shots/overview.png)

## What the Claude Code and Codex extensions don't do

The Claude Code and Codex extensions each work only with their own agent's conversations and run that agent as part of the VS Code window.

- The [**Conversations** sidebar](docs/conversations.md) lists the current workspace's Claude Code, Codex and OpenCode conversations together, including those you start in a terminal or elsewhere outside Agent Tower.
- By default, Agent Tower runs the agents in [its own background process](docs/background.md), so a turn keeps running after you close the conversation's tab or the VS Code window. In the Claude Code extension, closing the conversation's tab stops the turn.
- The [**Conversations** panel](docs/conversations-panel.md) collects questions from [work plans](docs/work-plan.md) across the workspace so you can answer them there.
- Conversations on the same machine can [message each other across agents](docs/messages.md).
- A Claude Code, Codex or OpenCode conversation can [supervise conversations](docs/supervisor.md) of all three agents: it passes your messages on to them, reads their work plans and latest replies, and gets a notice from Agent Tower when one of them needs you. A Claude Code supervisor can also start, open and close conversations.

## Install

With Remote-SSH, install Agent Tower on the remote machine, where the agent programs also run.

1. Make sure you have VS Code 1.96 or later. Install Agent Tower from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) or [Open VSX](https://open-vsx.org/extension/xnervwang/agent-tower).
2. Install `claude` for Claude Code or `codex` for Codex yourself if you use those agents. The first time you start or open an OpenCode conversation in a window, if Agent Tower cannot find OpenCode, you can select **Download OpenCode** in the notification it shows to get OpenCode 2.4.1 from GitHub. See [What you need](docs/getting-started.md#what-you-need).
3. Click **Agent Tower - Conversations** in the activity bar, then select **New in tab** or **New in sidebar** in the **New** bar at the top of the list to start a conversation.

## Coming from another extension

Agent Tower replaces four extensions by the same author: Claude Code Plus, Codex Plus, OpenCode Agent Plus, and Agent Plus, which the other three depend on. When Agent Tower first starts on a machine with data from those extensions, it makes a backup, copies their work plans and other data, carries over settings you changed, and asks whether to uninstall the extensions.

If you used the Claude Code or Codex extension, you can keep it installed and continue its conversations by opening them from the **Conversations** sidebar in Agent Tower's chat pages, as described in [Coming from the Claude Code and Codex extensions](docs/migrate.md#coming-from-the-claude-code-and-codex-extensions).

## Handbook

- Start here: [Getting started](docs/getting-started.md), [Coming from another extension](docs/migrate.md)
- The three agents: [Chat pages](docs/chat.md), [Claude Code](docs/claude.md), [Codex](docs/codex.md), [OpenCode](docs/opencode.md), [Conversations in the background](docs/background.md)
- Features: [Conversations sidebar](docs/conversations.md), [Organize conversations](docs/organize-conversations.md), [Archive and delete conversations](docs/archive-and-delete.md), [Temporary conversations](docs/temporary-conversations.md), [Work plan](docs/work-plan.md), [Plan bar](docs/plan-bar.md), [Conversations panel](docs/conversations-panel.md), [Notifications and the status bar](docs/notifications.md), [Messages between conversations](docs/messages.md), [Supervisor panel](docs/supervisor.md), [Skill search](docs/skill-search.md), [VS Code's request limit](docs/request-limit.md)
- Reference: [Settings and commands](docs/settings.md), [Token costs](docs/token-costs.md), [Known limits](docs/known-limits.md), [Uninstall](docs/uninstall.md), [FAQ](docs/faq.md)
- For extension authors: [The protocol](docs/protocol.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for building and testing the extension, including the window tests.

## License

Agent Tower uses the BSD 3-Clause license in [LICENSE](LICENSE).
