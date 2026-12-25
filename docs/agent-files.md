# Agent files

The **Agent Files** view lists the skills, rules, agents, commands and prompts in the places where Claude Code, Codex, Antigravity and OpenCode look for them. You can open and change them in one place.

## Open the view

Click the library icon, a row of books, in the activity bar. Its title is **Agent Tower - Agent Files**, and so is the side bar it opens. The view has an icon of its own, so you don't have to scroll past the work plan to find your skills.

## What the view lists

The view groups items by where it finds them. It hides empty groups.

| Group | What you see | How folder rows are named |
| --- | --- | --- |
| **User** | Your home folder, marked `~`. | Paths start at `~`. |
| **Workspace** | One group per workspace folder. If you have several, each group's description gives the folder's name. | Paths start at the workspace folder. Files directly in that folder appear under a row named after it. |
| **Plugins** | One row per installed plugin, with the plugin's name and its agent. | Paths start at the plugin's folder. |

If the view finds nothing, it says `No skills, rules, agents, commands or prompts of Claude Code, Codex, Antigravity or OpenCode were found.`

A folder row names the agents that look there, for example `Claude Code, OpenCode`. If the folder is a symbolic link, the row also shows its target, for example `→ ~/shelf/skills`.

Hover over a folder for its full path and what each agent reads there, for example `Read by Claude Code (skills), OpenCode (skills)`. If two paths lead to the same folder through a link, the folder appears once and the hover says `Also reached as <path>`. For a link, the hover includes `A link to <path>`.

Only existing folders and files appear. If an agent looks for individual files in a folder, such as `CLAUDE.md` in `~/.claude`, the folder appears only if at least one of those files exists. The row lists only those files.

A book icon marks each skill folder that contains a `SKILL.md`. The view also lists skills one folder deeper as `group/skill`. It skips folders whose names start with `.` inside a skills folder. Where an agent reads files in subfolders, the view lists their paths relative to the folder row, down to four levels. A folder row lists at most 500 items.

Hover over an item for its front matter `description` and its path. For a Codex agent's `.toml` file, the description comes from its `description` key. The hover includes `A link to <path>` for a link and `Installed by the plugin <name>` for a plugin item.

The home and workspace tables use locations from each agent's documentation or public source code. Codex's `.rules` files govern which commands it runs without asking. They are not instructions for the model. Antigravity's workflows are deprecated in favour of skills.

### In your home folder

These paths start at `~`, your home folder.

| Where | What | Read by |
| --- | --- | --- |
| `~/.claude/skills/<name>/SKILL.md` | Skills | Claude Code, OpenCode |
| `~/.agents/skills/<name>/SKILL.md` | Skills | Codex, Antigravity, OpenCode |
| `~/.codex/skills/<name>/SKILL.md` | Skills | Codex |
| `~/.gemini/config/skills/<name>/SKILL.md` | Skills | Antigravity |
| `~/.gemini/antigravity-cli/skills/<name>/SKILL.md` | Skills | Antigravity |
| `~/.gemini/skills/<name>/SKILL.md` | Skills | Antigravity |
| `~/.config/opencode/skills/<name>/SKILL.md` | Skills | OpenCode |
| `~/.config/opencode/skill/<name>/SKILL.md` | Skills | OpenCode |
| `~/.claude/CLAUDE.md` | Rules | Claude Code, OpenCode |
| `~/.claude/rules/**/*.md` | Rules | Claude Code |
| `~/.codex/AGENTS.override.md` | Rules | Codex |
| `~/.codex/AGENTS.md` | Rules | Codex |
| `~/.codex/rules/*.rules` | Command rules | Codex |
| `~/.gemini/AGENTS.md` | Rules | Antigravity |
| `~/.gemini/GEMINI.md` | Rules | Antigravity |
| `~/.gemini/config/AGENTS.md` | Rules | Antigravity |
| `~/.gemini/config/GEMINI.md` | Rules | Antigravity |
| `~/.gemini/config/rules/*.md` | Rules | Antigravity |
| `~/.config/opencode/AGENTS.md` | Rules | OpenCode |
| `~/.claude/agents/**/*.md` | Agents | Claude Code |
| `~/.codex/agents/**/*.toml` | Agents | Codex |
| `~/.gemini/config/agents/*.md`, `~/.gemini/config/agents/<name>/agent.md` | Agents | Antigravity |
| `~/.config/opencode/agents/**/*.md` | Agents | OpenCode |
| `~/.config/opencode/agent/**/*.md` | Agents | OpenCode |
| `~/.config/opencode/modes/*.md` | Agents | OpenCode |
| `~/.config/opencode/mode/*.md` | Agents | OpenCode |
| `~/.claude/commands/**/*.md` | Commands | Claude Code |
| `~/.gemini/config/global_workflows/*.md` | Commands (workflows) | Antigravity |
| `~/.gemini/config/workflows/*.md` | Commands (workflows) | Antigravity |
| `~/.config/opencode/commands/**/*.md` | Commands | OpenCode |
| `~/.config/opencode/command/**/*.md` | Commands | OpenCode |
| `~/.claude/output-styles/*.md` | Prompts (output styles) | Claude Code |
| `~/.codex/prompts/*.md` | Prompts | Codex |

Some paths depend on variables. The view uses the values available to VS Code's extension host.

| Path in the table | When a variable is set |
| --- | --- |
| `~/.claude` | Use the folder named by `CLAUDE_CONFIG_DIR`. |
| `~/.codex` | Use the folder named by `CODEX_HOME`. |
| `~/.config/opencode` | Use the folder named by `OPENCODE_CONFIG_DIR`. If that is not set but `XDG_CONFIG_HOME` is, use `opencode` inside the folder named by `XDG_CONFIG_HOME`. |

OpenCode looks for `~/.claude/CLAUDE.md` and `~/.claude/skills` in your home folder regardless of `CLAUDE_CONFIG_DIR`. On Windows, `~` is your user profile folder (`%USERPROFILE%`).

Codex still has two older locations: `~/.codex/prompts` and `~/.codex/skills`.

### In the workspace

These paths start at each workspace folder in the window.

| Where | What | Read by |
| --- | --- | --- |
| `.claude/skills/<name>/SKILL.md` | Skills | Claude Code, OpenCode |
| `.agents/skills/<name>/SKILL.md` | Skills | Codex, Antigravity, OpenCode |
| `.codex/skills/<name>/SKILL.md` | Skills | Codex |
| `.agent/skills/<name>/SKILL.md` | Skills | Antigravity |
| `.opencode/skills/<name>/SKILL.md` | Skills | OpenCode |
| `.opencode/skill/<name>/SKILL.md` | Skills | OpenCode |
| `CLAUDE.md` | Rules | Claude Code, OpenCode |
| `CLAUDE.local.md` | Rules | Claude Code |
| `AGENTS.md` | Rules | Claude Code, Codex, Antigravity, OpenCode |
| `.claude/CLAUDE.md` | Rules | Claude Code |
| `.claude/AGENTS.md` | Rules | Claude Code |
| `.claude/rules/**/*.md` | Rules | Claude Code |
| `AGENTS.override.md` | Rules | Codex |
| `.codex/rules/*.rules` | Command rules | Codex |
| `GEMINI.md` | Rules | Antigravity |
| `.agents/AGENTS.md` | Rules | Antigravity |
| `.agents/GEMINI.md` | Rules | Antigravity |
| `.agents/rules/*.md` | Rules | Antigravity |
| `.agent/rules/*.md` | Rules | Antigravity |
| `.claude/agents/**/*.md` | Agents | Claude Code |
| `.codex/agents/**/*.toml` | Agents | Codex |
| `.agents/agents/*.md`, `.agents/agents/<name>/agent.md` | Agents | Antigravity |
| `.opencode/agents/**/*.md` | Agents | OpenCode |
| `.opencode/agent/**/*.md` | Agents | OpenCode |
| `.opencode/modes/*.md` | Agents | OpenCode |
| `.opencode/mode/*.md` | Agents | OpenCode |
| `.claude/commands/**/*.md` | Commands | Claude Code |
| `.agents/workflows/*.md` | Commands (workflows) | Antigravity |
| `.opencode/commands/**/*.md` | Commands | OpenCode |
| `.opencode/command/**/*.md` | Commands | OpenCode |
| `.claude/output-styles/*.md` | Prompts (output styles) | Claude Code |

### Installed by plugins

The view lists files installed by plugins. It does not say whether a plugin is turned on.

| Agent | Where the view looks for plugins | What it lists in each plugin |
| --- | --- | --- |
| Claude Code | Plugins listed in `installed_plugins.json` in `~/.claude/plugins` or the folder named by `CLAUDE_CODE_PLUGIN_CACHE_DIR`. For a marketplace you added from a local folder, the view reads the plugin where it lies in that folder. | `skills/`, `commands/`, `agents/`, `output-styles/` and folders named in `plugin.json`. |
| Codex | `~/.codex/plugins/cache/<marketplace>/<plugin>/`. The view uses the `local` version folder if present, otherwise the highest version. | Skills, including skills Codex made from an older plugin's commands. |
| Antigravity | Each folder in `~/.gemini/config/plugins/` that contains a `plugin.json`. | `skills/`, `agents/` and `rules/`. |

OpenCode plugins add skills, commands and agents while OpenCode runs. They have no files for the view to list.

### What it leaves out

The view does not list:

- Folders above the workspace folder, even though several agents also look there up to the repository root.
- `CLAUDE.md` and `AGENTS.md` files in subfolders of the workspace.
- System-wide folders an administrator manages.
- Extra locations named in an agent's settings files.
- Agents' built-in skills or skills from MCP servers.

## Open a skill or a file

Click a skill or a file to open it in an editor. A skill opens its `SKILL.md`.

You can open a plugin item, but you cannot rename or delete it. Opening it shows the notice `<name> was installed by the plugin <plugin>: a plugin update overwrites it.`

## Make a skill or a rule

To make a skill:

1. Click **New Skill**, the folder with a plus in the view's title bar. Choose a skills folder. The list includes the four agents' skills folders in your home folder and each workspace folder, with the agents that look in each one. A missing folder says `Not there yet: it will be made`.
2. Enter a name of up to 64 characters. Use lowercase letters, digits and hyphens. The name must not already exist in the folder.
3. Enter a description of up to 1,024 characters. Say what the skill does and when the agent should use it.

Agent Tower makes `<folder>/<name>/SKILL.md` with `name` and `description` in its front matter and opens it. To use a specific skills folder without choosing from the list, use **New Skill** on its row or in its right-click menu. The command is also in the Command Palette as **Agent Tower: New Skill**.

To make a rule, click **New Rule**, the file with a plus in the title bar or on a rules folder's row. From the title bar, it first asks which rules folder.

| Agent | Home rules folder | Workspace rules folder |
| --- | --- | --- |
| Claude Code | `~/.claude/rules` | `.claude/rules` |
| Antigravity | `~/.gemini/config/rules` | `.agents/rules` |

Enter the file name. Agent Tower adds `.md` if you leave it out and opens the new file. The file is empty in a Claude Code rules folder. In an Antigravity rules folder, it starts with `trigger: always_on` in its front matter because Antigravity drops a rule file without a `trigger`.

## Rename or delete

Right-click a skill or a file and choose **Rename...** to enter a new name. For a skill, the same name rules apply as for a new skill. Agent Tower renames the folder and updates the `name` in its `SKILL.md` front matter, keeping any quotes. If there is no `name`, it does not add one. For a file, it keeps the extension if you leave it out.

Choose **Delete** from the right-click menu to see the confirmation dialog. It asks `Delete the skill <name>?` or `Delete <file>?`, shows the path and says the item goes to the trash. Choose **Move to Trash** to move the item to the system trash, or **Cancel** to keep it.

**Delete** never deletes an item outright. If no trash takes it, the view says `Couldn’t move <name> to a trash, so it was not deleted: <reason>`.

In Restricted Mode, **New Skill**, **New Rule**, **Rename...** and **Delete** say `Agent Tower changes nothing in Restricted Mode.` and change nothing. You can still list and open files.

## Copy a path or reveal it

Right-click a row and choose **Copy Path** to copy the path of the file it opens. For a skill, this is its `SKILL.md`. For a folder or plugin row, you get the folder's path.

**Reveal in Folder** opens the system's file manager at that path. The command is not available in remote windows other than WSL because the file manager on your computer cannot show those remote files.

## When the view reads the files

The view reads the folders each time you show it and when you click **Refresh** in its title bar. It does not watch the folders. If you change something elsewhere, click **Refresh** or show the view again to see it. Changes you make in the view appear at once.

## In a remote window

In a Remote - SSH, dev container or WSL window, Agent Tower runs on the remote machine. The view lists that machine's files, and its commands change them there.

VS Code has no trash for the remote machine's files. **Delete** moves the item to Agent Tower's own trash folder on the same file system: `<temporary folder>/.agent-tower-trash-<user id>/` for an item in a temporary folder, or `~/.agent-tower-chat/trash/` otherwise.

The notice says `Moved <name> to Agent Tower's trash in <folder>, as this window has no trash; it is emptied after 7 days.` Items there are deleted 7 days after they are moved. [Resources](resources.md#remove-or-unregister-an-item) uses the same trash.
