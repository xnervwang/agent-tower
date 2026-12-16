# Agent Tower

Agent Tower is an extension for VS Code and editors that install extensions from Open VSX. It has its own chat pages for Claude Code, Codex and OpenCode that you can open in an editor tab or in the sidebar. The Conversations sidebar shows one list of conversations from all three agents for the current workspace.

| Feature | What you get |
| --- | --- |
| [Chat pages](docs/chat.md) | Claude Code, Codex and OpenCode conversations in editor tabs or in the sidebar |
| [Conversations sidebar](docs/conversations.md) | Every agent's conversations for this workspace in one list, with pins, groups, title colours and read marks |
| [Conversations in the background](docs/background.md) | Turns that keep running when you close the tab or the window |
| [Work plan](docs/work-plan.md) and [plan bar](docs/plan-bar.md) | Each conversation's plan with a state on every row, and a bar above the message box that counts the rows by state |
| [Conversations panel](docs/conversations-panel.md) | The questions the plans ask you, across conversations, and the Answer view where you reply |
| [Messages between conversations](docs/messages.md) | Conversations on one machine send each other messages, across agents |
| [Supervisor panel](docs/supervisor.md) | A conversation that looks after others, passes your words to them and hears when one needs you |
| [Notifications and the status bar](docs/notifications.md) | A notification when a conversation needs you, and the count of those conversations in the status bar |

![The Agent Tower sidebar, a Claude Code conversation with its plan bar, and the Conversations panel](images/shots/overview.png)

## Install

- Install Agent Tower from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) or [Open VSX](https://open-vsx.org/extension/xnervwang.agent-tower).
- Agent Tower needs VS Code 1.96 or later, and the program of each agent you use: [What you need](docs/getting-started.md#what-you-need). Over Remote-SSH, install Agent Tower on the remote machine.
- Then click **Agent Tower - Conversations** in the activity bar: [Getting started](docs/getting-started.md).

## Coming from another extension

Agent Tower replaces Claude Code Plus, Codex Plus and OpenCode Agent Plus, along with their shared dependency, Agent Plus. The first time Agent Tower starts on a machine where those extensions left files, it backs up those files and copies the conversation work plans and other data. It carries over your settings and then asks whether to uninstall those extensions. The Conversations sidebar also lists conversations you started in the Claude Code and Codex extensions. You can continue them in Agent Tower's chat pages. See [Coming from another extension](docs/migrate.md).

## Handbook

Start here:

- [Getting started](docs/getting-started.md): what you need, how to install, and what you see afterwards
- [Coming from another extension](docs/migrate.md): what Agent Tower copies from Claude Code Plus, Codex Plus and OpenCode Agent Plus, your settings, and the Claude Code and Codex extensions

The three agents:

- [Chat pages](docs/chat.md): what the Claude Code, Codex and OpenCode chat pages share, and how to start and open conversations in them
- [Claude Code](docs/claude.md): what only Claude Code conversations have, the `claude` program and signing in
- [Codex](docs/codex.md): what only Codex conversations have, the `codex` program and signing in
- [OpenCode](docs/opencode.md): installing OpenCode, connecting a model provider, and coming from OpenCode Agent Plus
- [Conversations in the background](docs/background.md): turns that go on when you close the tab or the window

Features:

- [Conversations sidebar](docs/conversations.md): this workspace's conversations from every agent, and how to start, find and open them
- [Organize conversations](docs/organize-conversations.md): pins, title colours, read marks and groups
- [Archive and delete conversations](docs/archive-and-delete.md): archiving and restoring, what the list archives and deletes on its own, and deleting by hand
- [Temporary conversations](docs/temporary-conversations.md): conversations deleted a few minutes after you close them
- [Work plan](docs/work-plan.md): the plan of the conversation in front, its rows and states
- [Plan bar](docs/plan-bar.md): the summary of the plan above the message box
- [Conversations panel](docs/conversations-panel.md): the questions your plans ask, the Answer view where you answer them, and each conversation's brief
- [Notifications and the status bar](docs/notifications.md): the count of conversations that need you, and when and in which window a notification appears
- [Messages between conversations](docs/messages.md): how a message arrives, who can be messaged, and the limit on messages in a row
- [Supervisor panel](docs/supervisor.md): a conversation that looks after others for you, the panel where you choose them, and what it is told
- [Skill search](docs/skill-search.md): a command the agent runs to find the skills its own list leaves out or cuts short
- [VS Code's request limit](docs/request-limit.md): the limit that can leave a webview tab blank

Reference:

- [Settings and commands](docs/settings.md): every setting and command, with the chapter that explains it
- [Token costs](docs/token-costs.md): the token mode, which picks the features that may add to the agent's context, and what each one adds
- [Known limits](docs/known-limits.md): what only windows of one machine share, Restricted Mode, display languages
- [Uninstall](docs/uninstall.md): what to do before you uninstall, and what stays on disk
- [FAQ](docs/faq.md): questions such as why a conversation is missing from the list or a tab stays blank

For extension authors:

- [The protocol](docs/protocol.md): how an extension shows its agent's conversations in Agent Tower

## Contributing

Building, testing and running the window test: [CONTRIBUTING.md](CONTRIBUTING.md).

## License

BSD 3-Clause; see [LICENSE](LICENSE).
