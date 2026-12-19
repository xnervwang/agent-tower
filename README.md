# Agent Tower

When you watch each agent conversation yourself, answer its questions and approve its tool calls, you can keep about three to five conversations going at once. With Agent Tower, you run dozens: hand out tasks and spend your day talking to one supervisor that brings you only what needs your decision. A Claude Code, Codex or OpenCode conversation can supervise conversations of all three agents, and together the three agents give you access to dozens of models. Conversations on the same machine can work on a job together by sending questions, answers and results across agents and models.

![A Claude Code supervisor conversation and the eleven Claude Code, Codex and OpenCode conversations it manages in the Supervisor panel](images/shots/overview.png)

Agent Tower runs conversations in its own background process, so they keep working when you close a tab or quit VS Code; pending questions and tool approvals wait for you.

Each conversation tracks its tasks and their status in a plan. Agent Tower collects questions from every conversation's plan in the workspace so you can answer them in one place without opening the conversations. The supervisor reads the plan and latest reply of each conversation it manages and gets a notice from Agent Tower when a conversation needs you or stops with a task still in progress.

## Install

Install Agent Tower from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) or [Open VSX](https://open-vsx.org/extension/xnervwang/agent-tower) for VS Code 1.96 or later on Linux, macOS or Windows. With Remote-SSH, install it on the remote machine where the agents run.

Wherever you run the agents, work plans and supervisors need Python 3.7 or later. Install `claude` for Claude Code or `codex` for Codex; if Agent Tower cannot find OpenCode, it offers to download OpenCode 2.4.1 (see [what you need](docs/getting-started.md#what-you-need)). Agent Tower sets up its work plan plugin in all three agents. The first time it starts, you choose a token mode to control how much text the plugin adds to the agent's context.

Click **Agent Tower - Conversations** in the activity bar, then **New in tab** or **New in sidebar** in the **New** bar at the top of the conversation list to start a conversation. To make it a supervisor, keep it in front, open **Supervisor** in VS Code's bottom panel and tick the conversations it should manage.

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
