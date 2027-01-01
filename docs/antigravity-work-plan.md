# Work plans and supervisors in Antigravity

Like other agents' conversations, [Antigravity conversations](antigravity.md) keep a [work plan](work-plan.md). Agent Tower installs a plugin that provides the work plan and also lets you use an Antigravity conversation as a [supervisor](supervisor.md) for other conversations.

The [work plan](work-plan.md) in Antigravity conversations needs Agent Tower's `agent-work-plan` plugin. Agent Tower copies the plugin into `~/.gemini/config/plugins/agent-work-plan`, where `agy`, Antigravity's command line program, finds it automatically.

Antigravity conversations keep their plans in `~/.gemini/plugins/data/agent-work-plan-agent-tower/`. The folder holds one file per conversation, named after the conversation's ID, and stays on disk when you uninstall Agent Tower. See [What stays on disk](uninstall.md#what-stays-on-disk).

## When Agent Tower installs the plugin

Agent Tower installs or updates the plugin when you open a VS Code window in a trusted workspace and when you change the [token mode](token-costs.md#choose-a-token-mode) or `agentTower.chat.workPlan`. It skips installation in Interface features mode and in Custom mode when `agentTower.chat.workPlan` is off.

All VS Code windows with Agent Tower on your machine use the same plugin folder. An older build of Agent Tower does not replace the copy a newer build installed. If another plugin named `agent-work-plan` occupies the folder, Agent Tower skips installation without changing the folder.

On Windows, you can leave `agy` running during a plugin update. Agent Tower builds the new copy beside `~/.gemini/config/plugins/agent-work-plan` and normally swaps the folders by renaming them. While `agy` and the Model Context Protocol (MCP) server it starts for the plugin are running, the plugin folder stays in use and Windows cannot rename it. When the folder is in use, Agent Tower copies the new files over the old ones in place, one file at a time, and removes files the new copy doesn't include. It finishes by writing the file that marks the copy as its own. The plugin's hooks read the new files on their next run, but the running MCP server uses the old code until `agy` starts the server again. If installation fails, Agent Tower writes the error to its output channel. You see this warning once at the bottom right of that window: `Agent Tower couldn’t update the work plan plugin for Antigravity in <folder>: <reason>. Antigravity conversations keep using the copy already there, and Agent Tower will try again automatically.` Agent Tower retries one minute later and keeps trying until the plugin is in place. The wait doubles after each failed retry, up to 30 minutes between attempts.

The plugin's scripts run on the Node.js that comes with VS Code. Agent Tower keeps the launcher that starts Node.js in `~/.agent-tower/bin/`.

Hooks are actions the plugin runs at set points in a turn, such as adding the plan to the model's first request. The plugin's Model Context Protocol (MCP) server gives the model tools to change the plan. Skills are instruction files the model reads for a task. If the launcher can't find Node.js, the hooks and the MCP server don't start, so the model receives neither the plan nor the tools to change it.

## How the model keeps the plan

On the first model call of each turn, a plugin hook adds the conversation's plan as a system message to the request `agy` sends the model.

The model changes the plan through the plugin's MCP server, which `agy` names `agent-work-plan_work_plan`. The model uses `set_row` to change a row's state or note and `add_row` to add a row. The `set_summary` and `set_status` tools write the conversation's [brief](conversations-panel.md#see-where-a-conversation-stands). If the server is unavailable, the model runs the plugin's [row command](work-plan.md#how-the-agent-changes-a-row), `plan-row.js`, with `agy`'s `run_command` tool instead of the server's tools.

If the model is working but its plan shows no row as `doing`, a hook can append a reminder to the output of a tool call. A hook can extend a turn that would otherwise end so the model can bring the plan up to date. See [How the agent keeps the plan](work-plan.md#how-the-agent-keeps-the-plan).

## Turn the plugin off

Run `agy plugin disable agent-work-plan` to turn the plugin off without removing its files. You can turn it back on with `agy plugin enable agent-work-plan`. In the `agy` terminal interface, use `/plugin disable agent-work-plan` or `/plugin enable agent-work-plan`.

Agent Tower disables the plugin in Interface features mode and enables it again when you pick another token mode. If you turned the plugin off with `agy plugin disable`, it stays off, even when you change the token mode. Unless `agy` loads the plugin, Antigravity conversations have no work plan and cannot be [supervisors](supervisor.md).

## Review the work plan plugin

If `agy` 1.6.2 or later lists `agent-work-plan` as off even though your [token mode](token-costs.md#choose-a-token-mode) and Antigravity settings allow it, Agent Tower treats the plugin as waiting for review. You see `Work plan plugin off in Antigravity` above the plan in each Antigravity conversation. Point to the row for review steps. Clicking it does nothing.

Agent Tower installs `agent-work-plan` by copying it to `~/.gemini/config/plugins/agent-work-plan`. You approve its hooks yourself. In `agy` 1.6.2 or later, `/plugin` shows a plugin's hooks and the commands they run before you install or enable it, and a plugin marked `needs review` stays off until you do.

Once per VS Code window, Agent Tower shows the warning `Antigravity is keeping the work plan plugin off. Until agy loads it, Antigravity conversations have no work plan and cannot be supervisors. Review the hook commands for agent-work-plan in agy's /plugin menu or in the Antigravity app.`

1. Choose **Open Antigravity CLI** in the warning or run `agy` in a terminal.
2. Type `/plugin`, open the **Installed** tab and select `agent-work-plan`.
3. Press `Space` and read the commands its hooks run. Press `y` to confirm.

In the Antigravity app, open **Plugins**, then **Installed**. Choose **Enable** from the **⋮** menu beside `agent-work-plan`. Read the commands for the local shell hooks in the dialog and confirm.

**Open Antigravity CLI** runs `agy` in a VS Code terminal with the program, arguments and environment variables from the first channel in `agentTower.chat.antigravity.channels`. To see whether the plugin is on, Agent Tower runs `agy plugin list --json` on that channel after it installs or updates the plugin, when it first shows an Antigravity conversation's plan, when that terminal closes, and once a minute while the plugin waits for review. The row goes away when `agy` lists the plugin as enabled.

## Supervisors and skills

In a trusted workspace with the work plan on, you can [make an Antigravity conversation a supervisor](supervisor.md#make-a-conversation-a-supervisor) if `agy` has loaded Agent Tower's copy of the work plan plugin. The supervisor uses `run_command` to make its requests with the plugin's `steward-relay.js` and to read a conversation's state, open plan rows and latest reply with `steward-peek.js`. Like a Claude Code supervisor, it can make every request listed under [Ask a supervisor to act](supervisor.md#ask-a-supervisor-to-act).

The plugin's three skills hold the model's instructions for the [work plan](work-plan.md) (`maintain`), [messages between conversations](messages.md) (`messages`) and [supervising other conversations](supervisor.md) (`supervisor`). `agy` loads the plugin's skills itself. Skill search skips Antigravity conversations, regardless of the `agentTower.skillSearch` setting (see [Limits](skill-search.md#limits)).

`agy` uses only the first 24,000 bytes of a skill's main instruction file, `SKILL.md`. For a longer skill, the plugin moves whole sections into files in the skill's `references/` folder. In `SKILL.md`, each moved section's heading has a link to the file the model opens when it needs that section. The `maintain` and `supervisor` skills use this layout.

## See also

- [Antigravity](antigravity.md)
- [Work plan](work-plan.md)
- [Supervisor panel](supervisor.md)
