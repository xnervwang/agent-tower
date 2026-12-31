# Agent Tower handbook

## Start here

- [Getting started](getting-started.md): from installing to your first conversation
- [Install the agents](install-agents.md): installing Claude Code, Codex, OpenCode and Antigravity, from Agent Tower or by hand, and signing each in
- [Coming from another extension](migrate.md): Claude Code Plus, Codex Plus, OpenCode Agent Plus, or the Claude Code and Codex extensions

## The four agents

- [Chat pages](chat.md): starting and opening conversations, and the parts of the page all four agents share
- [Claude Code](claude.md): where `claude` comes from, signing in, and what a Claude Code page adds
- [Codex](codex.md): `codex app-server`, approvals and sandboxes, goals, and Codex Settings
- [Antigravity](antigravity.md): starting Antigravity conversations, models and modes, messages sent during a turn, when `agy` runs, and its settings, commands and limits
- [Set up Antigravity](antigravity-setup.md): installing `agy`, signing it in with a Google account or an API key, and its channels
- [Work plans and supervisors in Antigravity](antigravity-work-plan.md): the work plan plugin, how the model keeps the plan, reviewing its hooks with `agy` 1.6.2 or later, and Antigravity supervisors
- [OpenCode](opencode.md): installing OpenCode and connecting it to a model provider such as Amazon Bedrock
- [Conversations in the background](background.md): why a turn keeps going when you close its tab

## Features

- [Conversations sidebar](conversations.md): one list of this workspace's conversations, and how to find and open them
- [Organize conversations](organize-conversations.md): pins, title colours, read marks and groups
- [Archive and delete conversations](archive-and-delete.md): archiving, restoring, and how conversations without a message for some days are archived and later deleted on their own
- [Temporary conversations](temporary-conversations.md): conversations deleted a few minutes after you close them
- [Resources](resources.md): files, folders and worktrees a conversation registers, removed when you delete it, and the Resources view
- [Agent files](agent-files.md): the skills, rules, agents, commands and prompts the four agents read, in a view below the Work plan, and making, renaming and deleting them there
- [Work plan](work-plan.md): the Work plan view, its rows and their states
- [Plan bar](plan-bar.md): the plan's row counts, questions and supervisor, above the message box
- [Conversations panel](conversations-panel.md): questions from your plans, the Answer view where you reply to them, and each conversation's brief on where it stands
- [Notifications and the status bar](notifications.md): when Agent Tower tells you a conversation needs you
- [Messages between conversations](messages.md): how a message arrives, who can be messaged, and the limit on messages between two conversations
- [Supervisor panel](supervisor.md): letting one conversation look after others
- [Scheduled tasks](scheduled-tasks.md): prompts sent to a conversation at set times, also while VS Code is closed
- [Manage scheduled tasks](scheduled-tasks-manage.md): the Scheduled tasks view, a task's runs, and the tasks on a conversation's chat page
- [How scheduled tasks run](scheduled-tasks-runs.md): busy conversations, missed times and tasks that pause themselves
- [Run tasks while VS Code is closed](scheduled-tasks-closed.md): the background process with no window open, and how macOS, Windows and Linux start it (Login Items, Task Scheduler or crontab)
- [Tasks that start a new conversation](scheduled-tasks-new-conversations.md): each run starts one in a folder you choose
- [Tasks a model asks for](scheduled-tasks-models.md): approving or rejecting them
- [Tasks that run a command](scheduled-tasks-commands.md): a command run at set times, its output, logs, time limit and stopping
- [Skill search](skill-search.md): finding skills that the agent's own list leaves out
- [VS Code's request limit](request-limit.md): why a webview tab can stay blank, and the fix

## Reference

- [Settings and commands](settings.md): every setting and command, with the chapter that explains it
- [Token costs](token-costs.md): the token mode and what each feature adds to the agent's context
- [Known limits](known-limits.md): VS Code windows on one machine, Restricted Mode, display languages, and what works only on Linux
- [Uninstall](uninstall.md): the steps before you uninstall and the folders Agent Tower leaves behind
- [FAQ](faq.md): common questions, such as why a conversation is missing

## For extension authors

- [The protocol](protocol.md): listing another extension's conversations in Agent Tower
