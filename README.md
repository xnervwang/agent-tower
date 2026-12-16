# Agent Tower

Agent Tower is a VS Code extension, also available on Open VSX. You can open its chat pages for Claude Code, Codex, and OpenCode in an editor tab or in the **Agent Tower Chat** view in the sidebar.

The **Conversations** sidebar lists conversations from all three agents in your current workspace, including ones you start outside Agent Tower, such as in a terminal.

![The Agent Tower sidebar, a Claude Code conversation with its plan bar, and the Conversations panel](images/shots/overview.png)

## Features

| Feature | What you get |
| --- | --- |
| [Chat pages](docs/chat.md) | Messages, attachments, `/` commands, `@` mentions and permission requests on one page for all three agents |
| [Conversations sidebar](docs/conversations.md) | This workspace's conversations from every agent in one list, with pins, groups, title colours and read marks |
| [Conversations in the background](docs/background.md) | Turns that keep running after you close the tab or the window |
| [Work plan](docs/work-plan.md) and [plan bar](docs/plan-bar.md) | Each conversation's own list of what is left to do, summed up above the message box |
| [Conversations panel](docs/conversations-panel.md) | The questions every plan asks you, with an Answer view to reply |
| [Messages between conversations](docs/messages.md) | Conversations on one machine send each other messages, across agents |
| [Supervisor panel](docs/supervisor.md) | One conversation that manages others for you, relays your messages and gets a notice when one needs you |
| [Notifications and the status bar](docs/notifications.md) | A notification and a status bar count whenever a conversation needs you |

## Install

With Remote-SSH, install Agent Tower on the remote machine, where the agent programs also run.

1. Make sure you have VS Code 1.96 or later. Install Agent Tower from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) or [Open VSX](https://open-vsx.org/extension/xnervwang/agent-tower).
2. Install `claude` for Claude Code or `codex` for Codex yourself if you use those agents. The first time you start or open an OpenCode conversation in a window, if Agent Tower cannot find OpenCode, you can select **Download OpenCode** in the notification to get OpenCode 2.4.1 from GitHub. See [What you need](docs/getting-started.md#what-you-need).
3. Click **Agent Tower - Conversations** in the activity bar, then select **New in tab** or **New in sidebar** in the **New** bar at the top of the list to start a conversation. For a walkthrough, see [Getting started](docs/getting-started.md).

## Coming from another extension

Agent Tower replaces four extensions by the same author: Claude Code Plus, Codex Plus, OpenCode Agent Plus, and Agent Plus, which the other three depend on. The first time Agent Tower starts on a machine with data from those extensions, it makes a backup, copies their work plans and other data, carries over settings you changed, and asks whether to uninstall the extensions.

If you used the Claude Code or Codex extension, you can keep it installed and continue its conversations by opening them from the **Conversations** sidebar in Agent Tower's chat pages, as described in [Coming from the Claude Code and Codex extensions](docs/migrate.md#coming-from-the-claude-code-and-codex-extensions).

## Handbook

- Start here: [Getting started](docs/getting-started.md), [Coming from another extension](docs/migrate.md)
- The three agents: [Chat pages](docs/chat.md), [Claude Code](docs/claude.md), [Codex](docs/codex.md), [OpenCode](docs/opencode.md), [Conversations in the background](docs/background.md)
- Features: [Conversations sidebar](docs/conversations.md), [Organize conversations](docs/organize-conversations.md), [Archive and delete conversations](docs/archive-and-delete.md), [Temporary conversations](docs/temporary-conversations.md), [Work plan](docs/work-plan.md), [Plan bar](docs/plan-bar.md), [Conversations panel](docs/conversations-panel.md), [Notifications and the status bar](docs/notifications.md), [Messages between conversations](docs/messages.md), [Supervisor panel](docs/supervisor.md), [Skill search](docs/skill-search.md), [VS Code's request limit](docs/request-limit.md)
- Reference: [Settings and commands](docs/settings.md), [Token costs](docs/token-costs.md), [Known limits](docs/known-limits.md), [Uninstall](docs/uninstall.md), [FAQ](docs/faq.md)
- For extension authors: [The protocol](docs/protocol.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for instructions on building the extension, testing it, and running the window tests.

## License

Agent Tower uses the BSD 3-Clause license in [LICENSE](LICENSE).
