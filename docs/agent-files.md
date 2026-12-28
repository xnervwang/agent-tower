# Agent files

The **Agent Files** view lists skills, rules, agents (files that define custom agents), commands and prompts for Claude Code, Codex, Antigravity and OpenCode in your home folder (`~`), each workspace folder and the folders of installed Claude Code, Codex and Antigravity plugins. You can open a file, create a skill or rule, copy a path or reveal it in your system's file manager. You can rename a skill or file or move it to the trash unless a plugin installed it.

![The Agent Files side bar with skills and rules of Claude Code, Codex and other agents in the home folder and the workspace, and a Claude Code plugin's skill](../images/shots/agent-files.png)

## Open the view

Click the **Agent Tower** icon in the activity bar. **Agent Files** is the section below **Work plan**; it starts closed, so click its header to open it.

If you dragged the **Agent Files** view somewhere else before this version, it stays there. If you dragged its old library icon instead, the view is back under the **Agent Tower** icon. To bring a moved view back, drag it onto the **Agent Tower** icon or run **View: Reset View Locations**, which resets every moved view.

## What the view lists

The view groups items by where it finds them and hides empty groups. Within a group, each item sits under a row for the folder it is in.

| Group | What you see | How folder rows are named |
| --- | --- | --- |
| **User** | Your home folder, marked `~`. | Paths start at `~`. |
| **Workspace** | One group per workspace folder. If you have several, each group's description gives the folder's name. | Paths start at the workspace folder. Files directly in that folder appear under a row named after it. |
| **Plugins** | One row per installed plugin, with the plugin's name and the agent it is installed for. | Paths start at the plugin's folder. |

If the view finds nothing, it says `No skills, rules, agents, commands or prompts of Claude Code, Codex, Antigravity or OpenCode were found.`

Only existing folders and files appear. If an agent looks for individual files in a folder, such as `CLAUDE.md` in `~/.claude`, the folder appears only if at least one of those files exists. Other files in that folder stay hidden.

The home and workspace paths come from each agent's documentation or public source code. Codex's `.rules` files control which commands it runs without asking; they do not give the model instructions. Antigravity deprecates workflows, which the path tables below list as commands, in favour of skills.

### Folder rows and items

A folder row names the agents that look there, for example `Claude Code, OpenCode`. On a symbolic link's row, an arrow points to the target (`→ ~/shelf/skills`).

Hover over a folder for its full path and what each agent reads there: `Read by Claude Code (skills), OpenCode (skills)`. If two paths lead to the same folder through a link, the folder appears once and the hover says `Also reached as <path>`. For a link, the hover includes `A link to <path>`.

A book icon marks each skill folder that contains a `SKILL.md`. The view also lists skills one folder deeper: `skills/team/review/SKILL.md` appears as `team/review`, next to `skills/review/SKILL.md` as `review`. It skips folders whose names start with `.` inside a skills folder. Where an agent reads files in subfolders, the view lists their paths relative to the folder row, down to four levels. A folder row lists at most 500 items.

An item's hover shows its path and the `description` from its front matter, the YAML block at the top of the file. For a Codex agent's `.toml` file, the description comes from its `description` key. The hover also gives a link's target, `A link to <path>`, or the plugin that installed the item, `Installed by the plugin <name>`.

### In your home folder

These paths start at `~`, your home folder. On Windows, `~` is your user profile folder (`%USERPROFILE%`).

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

For paths under `~/.claude`, `~/.codex` and `~/.config/opencode`, the view reads the environment variables of the VS Code process that runs extensions (the extension host).

| Path in the table | When a variable is set |
| --- | --- |
| `~/.claude` | Use the folder named by `CLAUDE_CONFIG_DIR`. |
| `~/.codex` | Use the folder named by `CODEX_HOME`. |
| `~/.config/opencode` | Use the folder named by `OPENCODE_CONFIG_DIR`. If that is not set but `XDG_CONFIG_HOME` is, use `opencode` inside the folder named by `XDG_CONFIG_HOME`. |

OpenCode looks for `~/.claude/CLAUDE.md` and `~/.claude/skills` regardless of `CLAUDE_CONFIG_DIR`.

Codex still reads the deprecated `~/.codex/prompts` folder. It also reads `~/.codex/skills`, the deprecated predecessor of `~/.agents/skills`.

### In the workspace

These paths are relative to each workspace folder in the window.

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

The view does not say whether a plugin is turned on.

| Agent | Where the view looks for plugins | What it lists in each plugin |
| --- | --- | --- |
| Claude Code | Plugins listed in `installed_plugins.json`, read from the folder named by `CLAUDE_CODE_PLUGIN_CACHE_DIR`, or from `~/.claude/plugins` if that is not set. For a marketplace you added from a local folder, the view reads the plugin where it lies in that folder. | `skills/`, `commands/`, `agents/`, `output-styles/` and folders named in `plugin.json`. |
| Codex | `~/.codex/plugins/cache/<marketplace>/<plugin>/`. Inside `<plugin>/`, the view uses the version folder named `local` if present, otherwise the one with the highest version. | Skills, including skills Codex made from a plugin's commands. |
| Antigravity | Each folder in `~/.gemini/config/plugins/` that contains a `plugin.json`. | `skills/`, `agents/` and `rules/`. |

OpenCode loads plugin code at runtime. The skills, commands and agents those plugins add exist only while OpenCode runs, so there are no files for the view to show.

### What it leaves out

- Folders above the workspace folder, which several agents search up to the repository root.
- `CLAUDE.md` and `AGENTS.md` files in other subfolders of the workspace, such as `src/CLAUDE.md`.
- System-wide folders an administrator manages.
- Extra locations named in an agent's settings files.
- Agents' built-in skills or skills from MCP servers.

## Open a skill or a file

Click a file to open it in the editor, or click a skill to open its `SKILL.md`.

You can open a plugin item, but you cannot rename or delete it. Opening it shows the notice `<name> was installed by the plugin <plugin>: a plugin update overwrites it.`

## Make a skill or a rule

**New Skill** creates a `<name>` folder in a skills folder and opens its new `SKILL.md` file, with `name` and `description` in the front matter. **New Rule** creates and opens one Markdown file in a Claude Code or Antigravity rules folder.

Both commands are in the Command Palette, as **Agent Tower: New Skill** and **Agent Tower: New Rule**.

### Make a skill

1. Click **New Skill**, the folder with a plus in the view's title bar.
2. Choose a skills folder. You can choose from the four agents' skills folders in your home folder and in each workspace folder. Each entry names the agents that read from it. A missing folder says `Not there yet: it will be made`.
3. Enter a name of up to 64 characters. Use lowercase letters, digits and hyphens. The name must not already exist in the folder.
4. Enter a description of up to 1,024 characters. Say what the skill does and when the agent should use it.

To use a specific skills folder without choosing from the list, use **New Skill** on its row or in its right-click menu.

### Make a rule

Click **New Rule**, the file with a plus in the title bar or on a rules folder's row. From the title bar, it first asks which rules folder.

| Agent | Home rules folder | Workspace rules folder |
| --- | --- | --- |
| Claude Code | `~/.claude/rules` | `.claude/rules` |
| Antigravity | `~/.gemini/config/rules` | `.agents/rules` |

Enter the file name. Agent Tower adds `.md` if you leave it out and opens the new file. The file is empty in a Claude Code rules folder. In an Antigravity rules folder, it starts with `trigger: always_on` in its front matter because Antigravity ignores a rule file without a `trigger`.

## Rename or delete

Right-click a skill or a file and choose **Rename...** to enter a new name. For a file, Agent Tower keeps the extension if you leave it out. When you rename a skill, follow the naming rules for creating one. Agent Tower renames the folder and updates the `name` in its `SKILL.md` front matter, keeping any quotes. If there is no `name`, it does not add one.

Choose **Delete** from the right-click menu to see the confirmation dialog. It asks `Delete the skill <name>?` or `Delete <file>?`, shows the path and says the item goes to the trash. Choose **Move to Trash** to confirm or **Cancel** to keep the item.

In a local window, **Delete** moves the item to the system's trash. To return it to its original folder, choose **Put Back** on macOS or **Restore** in the Windows Recycle Bin or a Linux file manager, then click **Refresh** in the view's title bar.

If Agent Tower cannot move the item to the trash, the view says `Couldn’t move <name> to a trash, so it was not deleted: <reason>`.

## Copy a path or reveal it

Right-click a row and choose **Copy Path** to copy the path of the file it opens. On a skill row, you get the path to its `SKILL.md`. On a folder or plugin row, you get the path to the folder itself.

**Reveal in Folder** opens the system's file manager at that path. The command is not available in remote windows other than WSL because the file manager on your computer cannot show those remote files.

## When the view reads the files

The view reads the folders each time you show it and when you click **Refresh** in its title bar. It does not watch the folders. Changes you make in the view appear at once.

## In Restricted Mode

In [Restricted Mode](known-limits.md#restricted-mode), VS Code turns off **New Skill**, **New Rule**, **Rename...** and **Delete**. You can still list and open files and copy their paths.

## In a remote window

In a Remote - SSH, dev container or WSL window, Agent Tower runs on the remote machine. The view lists and changes that machine's files.

VS Code has no trash for the remote machine's files. **Delete** moves the item to Agent Tower's own trash folder on the same file system: `<temporary folder>/.agent-tower-trash-<user id>/` for an item in a temporary folder, or `~/.agent-tower-chat/trash/` otherwise.

The notice says `Moved <name> to Agent Tower's trash in <folder>, as this window has no trash; it is emptied after 7 days.` The seven days count from the time you move each item to the trash. [Resources](resources.md#remove-or-unregister-an-item) uses the same trash.

Each item keeps its name in Agent Tower's trash and has its own subfolder whose name starts with the time it was moved. There is no restore command. The item's original path is on the line `agent files: <path> went to Agent Tower's trash in <folder>, as this window's file system has no trash` in the **Agent Tower** channel of the **Output** panel; move the item back there yourself, for example with `mv` in a terminal on that machine, and click **Refresh**.
