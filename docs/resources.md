# Resources

A Claude Code, Codex or OpenCode conversation in Agent Tower can register files, folders and git worktrees it makes on this machine for its own work. When you delete the conversation in Agent Tower, you can choose which of those items to remove along with its scratch folder.

## How a conversation registers what it made

The agent gets instructions to register a path as soon as it makes it, if the path belongs to that conversation's work alone. Examples include a copy of a repository, test data or build output in the temporary folder, and a git worktree the agent adds. The instructions exclude your project files, anything you ask the agent to make for you, and the conversation's scratch folder. Agent Tower already offers to remove the scratch folder when you delete the conversation.

| Agent | How it registers a path |
| --- | --- |
| Claude Code | The [work plan](work-plan.md) plugin gives the agent a `resources` skill. The agent runs the plugin's `resources.py` script with the path to its plan file. |
| Codex | The work plan plugin's MCP server gives the agent a `resources` tool that runs the same script. The tool can write outside your workspace without the approval a shell command would need. |
| OpenCode | The plugin adds a `resources` tool that runs the same script. OpenCode gets no skill for it. The tool's description tells the agent when to use it. |

### Add, drop, list or share paths

| Action | What it does |
| --- | --- |
| Add | Registers a path. The script checks whether it is a `file` or `dir`. For a linked git worktree, the agent must give the kind `worktree` so Agent Tower removes it with git. The repository's main work tree cannot be registered. |
| Drop | Takes a path out of this conversation's registration and leaves it on disk. |
| List | Shows what the conversation has registered. |
| Share | Registers paths for another conversation by its key: a Claude Code session ID, `codex:<thread id>` or `opencode:<session id>`. Both conversations hold the paths, so deleting either one leaves them on disk while the other holds them. With the move option, only the other conversation keeps the paths in its registration. |

The script refuses the following paths. It writes nothing and gives one sentence explaining why.

- A path that does not exist
- The root of a file system, your home folder or the temporary folder itself
- The working folder or a folder above it
- A git repository's main work tree
- The conversation's scratch folder or a folder above it
- The folders where Agent Tower keeps plans and registrations

### Where registrations are stored

Agent Tower keeps one registration file per conversation at `~/.agent-tower-chat/resources/<source id>/<session id>.json`. If you set `AGENT_TOWER_CHAT_HOME`, the `resources` folder is under that directory. The source ID is `claude-code`, `codex` or `opencode`.

Each entry records the path, its kind (`file`, `dir` or `worktree`), the registration time, the name of the machine that made it, and the path's device and inode number at registration. An entry can include a note. A worktree entry also records the repository's main work tree. A shared entry records which conversation it came from.

Agent Tower can read a registration written by a newer version of Agent Tower, but does not change it.

## What deleting a conversation removes

When you choose [**Delete...**](archive-and-delete.md#delete-a-conversation) for a conversation with a scratch folder or registered items, the confirmation lists the items with a checkbox for each. The title is `Delete “<title>”?`, or `Delete <N> conversations?` if you select several. The box says `Checked items are removed with it. You can’t undo deleting the conversation.` With no scratch folder and nothing registered, you get the usual dialog.

Above the items, a line says what the agent deletes, just as it does in the usual dialog. For example, `Codex: the rollout (91.9 KB)`. If you select several conversations, each has its own line with its items underneath. Each item shows its path, then its kind, size and whose it is, such as `worktree · 1.2 GB · made by this conversation`. A shared item shows `from “<title>”`. An unticked item also says why it is unticked.

Press Enter, choose **OK** or select **Delete** in the list's title bar to confirm. Closing the list, including with Escape, cancels without deleting anything.

The agent deletes the conversation first. Agent Tower then removes the items you left ticked and removes the conversation's registration file. If the agent refuses or fails to delete a conversation, its scratch folder, registered items and registration file stay in place. Conversations you delete together do not count as holding each other's items.

### What is ticked

Agent Tower ticks the scratch folder, a worktree that git still lists for its repository, and a file or folder whose resolved path is inside `/tmp` or the system's temporary folder. An item is ticked by default only if its device and inode still match, this machine made it and no other conversation holds it. It must also be neither a workspace folder nor a folder containing one.

| Reason shown on an unticked item | Can you tick it? |
| --- | --- |
| `changed since it was registered` | Yes |
| `outside the temporary folder` | Yes |
| `git no longer lists it as a worktree` | Yes |
| `a workspace folder is in it` | Yes |
| `kept: made on <machine>` | No |
| `kept: “<title>” also holds it` | No |
| `no longer there` | No |

### How each kind is removed

| Kind | How Agent Tower removes it |
| --- | --- |
| Git worktree | Runs `git -C <repository> worktree remove <path>` without `--force` and without a shell. Git refuses to remove a worktree with changes or untracked files. Agent Tower keeps it and shows git's reason. Removing a worktree keeps its branch. |
| Registered symbolic link | Removes only the link. |
| File or folder | Moves it whole to the system's trash. Links inside a folder move as links, and their targets stay in place. |

If the window has no system trash, as in some remote windows, Agent Tower uses its own trash folder on the item's file system: `<temporary folder>/.agent-tower-trash-<user id>/` for an item in a temporary folder, or `~/.agent-tower-chat/trash/` otherwise. Agent Tower empties its trash folders of items moved there more than 7 days ago.

Only if no trash on the item's file system can take it does Agent Tower delete it outright. The **Agent Tower** output channel then says `resources: "<path>" was deleted outright: no trash on its file system`.

Agent Tower keeps an item that has changed since registration, even if you tick it. For each item it keeps, the **Agent Tower** output channel shows `resources: kept "<path>": <reason>`. For one item, you also see `Couldn’t remove <path>: <reason>`. For several, you see `Couldn’t remove <N> items the conversations registered. The Agent Tower output channel lists them with the reasons.`

### Deletions with no list

For a [temporary conversation](temporary-conversations.md#what-is-deleted), you get no list when its wait ends, when you choose **Delete Now**, or when you close it before sending a message. You also get no list when the conversations list deletes an archived conversation after `agentTower.sessions.deleteAfterDays`. In each case, Agent Tower removes only the items ticked by default, after the agent deletes the conversation.

## The Resources view

**Resources** is the third view in the [**Conversations** tab](conversations-panel.md) of the bottom panel, after **Conversations** and **Answer**. If your VS Code display language is Simplified Chinese, the view is named **资源**. It shows what the conversation in front has registered. This is the same conversation you see in the **Work plan** view. The view appears once a conversation on this machine registers something, and goes again when nothing is registered.

### Read an item

Each item's name is the last part of its path. Its description shows the kind and size, such as `dir · 34 MB`, or `missing` if the path is no longer there. Agent Tower counts the size after the item appears, for up to 2 seconds or 200k files and folders. If the count reaches either limit, the size starts with `≥`, as in `≥ 3.1 GB`.

Hover over an item to see its full path, `Registered <time>` and any note. For a shared item, `From “<title>”` names the conversation it came from. `Also held by` lists the titles of other conversations that hold it. If another machine made the item, you see `Made on <machine>`.

With no conversation in front, the view says `No conversation is in front.` If the conversation has nothing registered, it says `No resources registered by the conversation in front.`

### Remove or unregister an item

| Button | What it does |
| --- | --- |
| **Remove Now** (trash can) | Available for items that still exist and were made on this machine. It asks `Remove <path> now?` and names any other conversations that hold the item. Choose **Remove** to remove the item as you would when deleting a conversation and take it out of every registration that holds it. |
| **Unregister** (X) | Takes the item out of this conversation's registration and leaves it on disk. This button appears on every item and is the only button on a missing item. |

After **Remove Now**, you see `Removed <path>.`, `Deleted <path> outright: its file system has no trash.` or `Couldn’t remove <path>: <reason>`.

In [Restricted Mode](known-limits.md#restricted-mode), both buttons say `Agent Tower changes nothing in Restricted Mode.` and make no changes.

## Settings

In the [**Custom** token mode](token-costs.md#custom-each-features-own-setting), you can turn registration on or off with `agentTower.chat.resources`; **All features** turns it on, and **Essential features** and **Interface features** turn it off. When registration is off, new Claude Code and Codex conversations do not list the `resources` skill, and new Codex conversations do not get the `resources` tool; OpenCode conversations, including ones already open, do not get the `resources` tool from your next message onward. The script registers nothing and says registration is switched off. Earlier registrations still appear in **Resources**, and you can still choose their items when you delete the conversation.

When registration is off, Agent Tower keeps the `resources` skill out of Codex's skill list by writing a `[[skills.config]]` entry with `name = "agent-work-plan:resources"` and `enabled = false` to Codex's `config.toml`. The entry applies to every Codex session that uses that `CODEX_HOME`, including sessions you start in a terminal or on Codex's own page. Agent Tower leaves Codex's copy of the plugin unchanged because Codex asks you to trust the plugin's hooks again whenever its files change.

When you turn registration back on, Agent Tower removes the entry regardless of who wrote it. Removing the work plan plugin from Codex also removes the entry. To keep the skill off in every mode, add `agent-work-plan:resources` to `agentTower.chat.codex.disabledSkills`.

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.resources` | `true` | Lets Claude Code, Codex and OpenCode conversations register the files, folders and git worktrees they make on this machine, and gives them the `resources` skill or tool that does it. Used only in the **Custom** token mode; **All features** turns it on, **Essential features** and **Interface features** off |

## Limits

If a conversation is deleted outside Agent Tower, for example in Codex's own app or by Claude Code's `cleanupPeriodDays` cleanup, its registration file stays in place. Nothing removes the items it registered.

A conversation from another extension's source has no scratch folder in the list; that extension deletes the conversation's files as it did before. A conversation run by an earlier build of Agent Tower's conversation host, which does not recognize the option to keep the scratch folder, loses its scratch folder with the conversation whether or not you tick it.

You can choose different token modes or `agentTower.chat.resources` values in editors on one machine, such as VS Code and VS Code Insiders, or on machines that share your home folder. Claude Code reads the work plan plugin from one copy that Agent Tower keeps for all editors on the machine. When you start a window or change its token mode or `agentTower.chat.resources` setting, the copy follows that window's settings. A window with an older choice leaves the copy unchanged.

Editors that use the same `CODEX_HOME` share the `config.toml` entry, and the last editor to write it determines whether the skill is listed in new Codex conversations. Agent Tower writes the entry or removes it according to the editor's settings when it starts Codex for that editor's conversations and again when you change the setting in that editor.

Editors also share the plugin's settings file, so the last window to write that file determines whether the plugin refuses a registration. If your editors have different settings, a conversation can have the `resources` skill or tool and still have its registrations refused, or lack them while registration is on.

If several machines share your home folder, you can remove an item only on the machine that made it.

## See also

- [Archive and delete conversations](archive-and-delete.md)
- [Temporary conversations](temporary-conversations.md)
- [Conversations panel](conversations-panel.md)
- [Token costs](token-costs.md)
- [Settings and commands](settings.md)
