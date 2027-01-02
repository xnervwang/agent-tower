# Resources

A Claude Code, Codex or OpenCode conversation in Agent Tower can register files, folders and git worktrees it makes on this machine for its own work. An Antigravity conversation can't register them. When you delete the conversation, you can choose which of those items to remove along with its scratch folder.

## How a conversation registers what it made

Agent Tower's instructions tell the agent to register paths created solely for the conversation's work as soon as it creates them. Examples include test data or build output in the temporary folder and a git worktree the agent adds. The instructions exclude your project files, anything you ask the agent to make for you, and the conversation's scratch folder. Agent Tower already offers to remove the scratch folder when you delete the conversation.

| Agent | How it registers a path |
| --- | --- |
| Claude Code | The [work plan](work-plan.md) plugin gives the agent a `resources` skill. The agent runs the plugin's `resources.js` script with the path to the conversation's work plan file. |
| Codex | The work plan plugin gives the agent a `resources` skill too, and the plugin's MCP server adds a `resources` tool that runs the same script. The tool can write outside your workspace without the approval a shell command would need. |
| OpenCode | The plugin adds a `resources` tool that runs the same script. OpenCode gets no skill for it. The tool's description tells the agent when to use it. There is no such tool on OpenCode 1, where the plugin adds nothing. |

### Add, drop, list or share paths

| Action | What it does |
| --- | --- |
| Add | Registers a path, and the script works out whether it is a `file` or a `dir`. For a linked git worktree, the agent must give the kind `worktree` so Agent Tower removes it with git. |
| Drop | Unregisters a path for this conversation and leaves it on disk. |
| List | Shows what the conversation has registered. |
| Share | Registers paths for another conversation by its key: a Claude Code session ID, `codex:<thread id>` or `opencode:<session id>`. Both conversations then hold the paths, so deleting one of them leaves the paths on disk for the other. With the move option, only the other conversation holds them afterwards. |

The script refuses the following paths. It writes nothing, and the agent gets a line that starts with `Not registered:` and gives the reason.

- A path that does not exist
- The root of a file system, your home folder or the temporary folder itself
- The agent's working folder or a folder above it
- A git repository's main work tree
- The conversation's scratch folder or a folder above it
- The folders where Agent Tower keeps plans and registrations

### Where registrations are stored

Agent Tower keeps one registration file per conversation at `~/.agent-tower-chat/resources/<source id>/<session id>.json`. If you set `AGENT_TOWER_CHAT_HOME`, the `resources` folder is under that directory. The source ID is `claude-code`, `codex` or `opencode`.

When a path is registered, the entry records the path, its kind (`file`, `dir` or `worktree`), the time, the name of the machine that made the item, and the path's device and inode number. Agent Tower compares the two numbers later to check whether the path still points to the same file or folder.

Agent Tower stores both numbers as text to preserve every digit of the large inode numbers NTFS can assign. On Windows, Agent Tower compares only the low 32 bits of the device number, the part that both Python and Node report there. An earlier version of Agent Tower treats an entry with its numbers stored as text as having no numbers, and leaves it unticked (see [What is ticked](#what-is-ticked)).

Entries can include a note. For a worktree, the script also records the repository's main work tree; for a shared entry, it records which conversation the entry came from.

Agent Tower can read a registration written by a newer version, but does not change it.

### Worktrees Agent Tower registers

When a supervisor starts a new conversation in a new worktree, Agent Tower creates the worktree in `.claude/worktrees/<name>` of the repository's main work tree, on a new branch of the same name. Whichever agent the new conversation uses, Agent Tower registers the worktree as the conversation's own before it sends the first message. If you delete the conversation, the deletion list offers to remove the worktree and its branch as described in [What deleting a conversation removes](#what-deleting-a-conversation-removes). If the conversation does not start, Agent Tower runs `git worktree remove` without `--force` and deletes the branch only if it still points at the commit it was made from. The supervisor is told in the answer to its request that the worktree was taken back.

## What deleting a conversation removes

If any selected conversation has a scratch folder or registered items, [**Delete...**](archive-and-delete.md#delete-a-conversation) opens a confirmation list. The list has a row for each conversation being deleted, including those with no items. Each scratch folder and registered item has its own checkbox under its conversation's row. For one conversation, the list is titled `Delete “<title>”?` and the input box says `You can’t undo this. Unchecked items stay; the conversation goes.` If you select several conversations, the title is `Delete <N> conversations?` and the input box says `You can’t undo this. Unchecked items stay; the conversations go.` With no scratch folder and nothing registered, you get the usual dialog.

Among the conversations being deleted, those with items come before those with none. Each conversation's row shows `“<title>”` with the description `conversation · <agent>`. If the agent says what it deletes, that text follows its name, as in `conversation · Codex: the rollout (91.9 KB)`. The conversation's checkbox starts ticked and stays ticked if you try to untick it. Confirming deletes the conversation even if you untick all its items. Each item shows its path followed by its kind, its size and where it came from, such as `worktree · 1.2 GB · made by this conversation`. Shared items show `from “<title>”`, and the list gives a reason for each empty checkbox.

If the conversation is still running, a second line under its row says `It’s still running. Stop and Delete stops it first, and discards any messages waiting to go in.` A selected conversation that is left alone has a row at the end of the list with an empty checkbox you cannot tick. Its description is `conversation · <agent> · left alone: <reason>`. For a pinned conversation, the description ends with `left alone: it is pinned`.

Directly below a registered worktree, Agent Tower lists the local branch checked out there as `branch <name>`, unless its HEAD is detached, git no longer lists the worktree, or you cannot tick the worktree's box.

| Description | When it appears |
| --- | --- |
| `local branch · merged into <branch>` | The branch is merged into the default branch, such as `main` or `origin/main`. The box is ticked. |
| `local branch · merged into <branch> · its worktree is not ticked` | The branch is merged, but Agent Tower leaves its worktree unticked by default, and the branch too. |
| `local branch · <reason>` | The box is unticked for the reason given; see [What is ticked](#what-is-ticked). |
| `local branch · kept: <reason>` | You can't tick the box. |

Press Enter, choose **OK** or select **Delete** in the list's title bar to confirm. Closing the list, including with Escape, cancels without deleting anything.

The agent deletes the conversation first. Agent Tower then removes the items you left ticked and deletes the conversation's registration file. If the agent refuses or fails to delete a conversation, its scratch folder, registered items and registration file stay in place. If only the conversations you delete together hold an item, the item is not kept back for being shared.

### What is ticked

Agent Tower ticks the scratch folder by default. A registered worktree can also be ticked by default if git still lists it for its repository. For a registered file or folder, the resolved path must be inside `/tmp` or the system's temporary folder. In each case, the registered item must be from this machine and its device and inode number must still match those recorded at registration. Agent Tower leaves the box unticked if another conversation holds the item or if the item is or contains a workspace folder.

When Agent Tower ticks a worktree by default, it also ticks the branch if the branch is merged into the default branch. Agent Tower uses the branch that `origin/HEAD` points to as the default. If there is no `origin/HEAD`, Agent Tower uses `main` if it exists locally or under `origin`, then `master` if it exists in either place.

Agent Tower checks the local default branch, its upstream and `origin/<default branch>`, in that order. The description names the first of these branches that contains the checked-out branch's changes. Agent Tower treats the checked-out branch as merged if its tip is an ancestor of any of the tips it checks.

A file comparison also establishes a merge if, since the checked-out branch split from one of these branches, each file it added or changed has the same content on that branch and each file it deleted is absent there. Agent Tower recognizes a squash merge or cherry-pick when the files match this way.

| Reason shown on an unticked item | Can you tick it? |
| --- | --- |
| `changed since it was registered` | Yes, but Agent Tower still keeps it |
| `outside the temporary folder` | Yes |
| `git no longer lists it as a worktree` | Yes |
| `a workspace folder is in it` | Yes |
| `<N> files differ from <branch>` | Yes, and Agent Tower deletes the worktree's checked-out branch even though the default branch lacks some of its changes |
| `its worktree is not ticked` | Yes, but Agent Tower deletes the branch only if it removes the worktree |
| `no default branch to compare it with` | Yes |
| `git could not compare it with <branch>` | Yes |
| `kept: it is the default branch` | No |
| `kept: also checked out in <path>` | No |
| `kept: made on <machine>` | No |
| `kept: “<title>” also holds it` | No |
| `no longer there` | No |

### How each kind is removed

| Kind | How Agent Tower removes it |
| --- | --- |
| Git worktree | Runs `git -C <repository> worktree remove <path>` without `--force` and without a shell. Git refuses to remove a worktree that has changes or untracked files, and Agent Tower then leaves it in place and shows git's reason. You can leave the branch unticked to keep it when Agent Tower removes the worktree. |
| Branch of a worktree | Agent Tower runs `git -C <repository> branch -D -- <branch>` without a shell. The branch stays if you leave the worktree unticked or git refuses to remove it because of changes or untracked files. If the branch now points to a different commit than it did when the list appeared, Agent Tower keeps it. Branches on the remote and remote-tracking branches such as `origin/<branch>` stay. |
| A registered path that is a symbolic link | Removes only the link. |
| File or folder | Moves it whole to the system's trash. Links inside a folder move as links, and their targets stay in place. |

If the window has no system trash, as in some remote windows, Agent Tower uses its own trash folder on the item's file system: `<temporary folder>/.agent-tower-trash-<user id>/` for an item in a temporary folder, or `~/.agent-tower-chat/trash/` otherwise. Items in Agent Tower's own trash folders are deleted 7 days after they are moved there.

Agent Tower deletes the item outright only if no trash on its file system can take it. The **Agent Tower** output channel then says `resources: "<path>" was deleted outright: no trash on its file system`.

An item whose device or inode number no longer matches its registration stays in place, even if you tick it. For each item Agent Tower keeps, the **Agent Tower** output channel shows `resources: kept "<path>": <reason>`. You also see `Couldn’t remove <path>: <reason>` if Agent Tower keeps one item. When it keeps several, the message is `Couldn’t remove <N> items the conversations registered. The Agent Tower output channel lists them with the reasons.` For a branch, Agent Tower shows `branch <name>` in place of `<path>` in the output channel and the single-item notification.

### Deletions with no list

No list appears when a [temporary conversation](temporary-conversations.md#what-is-deleted) is deleted when the countdown after you close it ends, when you choose **Delete Now**, or when you close it before sending a message. None appears either when [the conversations list deletes an archived conversation](archive-and-delete.md#what-the-list-archives-and-deletes-on-its-own) after `agentTower.sessions.deleteAfterDays`. After the agent deletes the conversation, Agent Tower removes only the items ticked by default. With no list, Agent Tower deletes a worktree's local branch only if it removes the worktree and the branch is merged into the default branch.

## The Resources view

**Resources** is the third view in the [**Conversations** tab](conversations-panel.md) of the bottom panel, after **Conversations** and **Answer**. When you select a conversation in the **Conversations** view, **Resources** lists the files, folders and worktrees that conversation has registered. Under each conversation, the **Conversations** view also shows rows for its plan questions and for the plan rows it is working on. Selecting one of those rows counts as selecting the conversation it belongs to. While no conversation is selected there, it shows the conversation in front, the one the **Work plan** view follows. To clear the selection, press Escape in the **Conversations** view. If your VS Code display language is Simplified Chinese, the Resources view is named **资源**. The view is hidden while no conversation has a registration file.

### Read an item

Each item's name is the last part of its path. Its description shows the kind and size, such as `dir · 34 MB`, or `missing` if the path is no longer there. Agent Tower calculates the size after the item appears and stops after 2 seconds or 200k files and folders, whichever comes first. If counting stops at either limit, the size starts with `≥`, as in `≥ 3.1 GB`.

Hover over an item to see its full path, `Registered <time>` and any note. For a shared item, `From “<title>”` names the conversation it came from. `Also held by` lists the titles of other conversations with a registration for the item. `Made on <machine>` identifies the machine when it differs from the one you're using.

The empty view shows one of three messages: `No conversation is selected in Conversations or in front.`, `No resources registered by the conversation selected in Conversations.` or `No resources registered by the conversation in front.`

### Remove or unregister an item

| Button | What it does |
| --- | --- |
| **Remove Now** (trash can) | Available for items that still exist and were made on this machine. The prompt asks `Remove <path> now?` and names any other conversations that hold the item. Choose **Remove** to confirm. Agent Tower uses the same removal method as for conversation deletion and unregisters the item from every conversation that holds it. |
| **Unregister** (X) | Unregisters the item for this conversation and leaves it on disk. Every item has this button, and a missing item has only this one. |

After **Remove Now**, you see `Removed <path>.`, `Deleted <path> outright: its file system has no trash.` or `Couldn’t remove <path>: <reason>`.

In [Restricted Mode](known-limits.md#restricted-mode), both buttons only show `Agent Tower changes nothing in Restricted Mode.`

## Settings

In the [**Custom** token mode](token-costs.md#custom-each-features-own-setting), you can turn registration on or off with `agentTower.chat.resources`. When registration is off, new Claude Code and Codex conversations omit the `resources` skill. The `resources` tool is unavailable in new Codex conversations and, from your next message onward, in OpenCode conversations, including those already open. The script refuses registration requests and replies that registration is switched off. Earlier registrations still appear in **Resources**, and you can still choose their items when you delete the conversation.

To keep the `resources` skill out of Codex's skill list while registration is off, Agent Tower writes a `[[skills.config]]` entry with `name = "agent-work-plan:resources"` and `enabled = false` to Codex's `config.toml`. The entry applies to every Codex session that uses the same `CODEX_HOME`, including sessions you start in a terminal or on Codex's own page. Agent Tower leaves Codex's copy of the plugin unchanged because Codex asks you to trust the plugin's hooks again whenever its files change.

Agent Tower removes the entry when you turn registration back on, whoever wrote it, or when you remove the work plan plugin from Codex. To keep the skill off in every mode, add `agent-work-plan:resources` to `agentTower.chat.codex.disabledSkills`.

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.resources` | `true` | Lets Claude Code, Codex and OpenCode conversations register the files, folders and git worktrees they make on this machine, through the `resources` skill or tool. Used only in the **Custom** token mode; **All features** turns it on, **Essential features** and **Interface features** off |

## Limits

### Deleting and removing

If a conversation is deleted outside Agent Tower, for example in Codex's own app or by Claude Code's `cleanupPeriodDays` cleanup, its registration file stays in place. Nothing removes the items it registered.

A conversation from another extension has no scratch folder in the confirmation list; that extension deletes the conversation's files itself. Earlier builds of Agent Tower's conversation host do not recognize the option to keep the scratch folder. If one of those builds runs a conversation, deleting the conversation removes its scratch folder even if you untick it.

If several machines share your home folder, you can remove an item only on the machine that made it.

### Editors with different settings

You can choose different token modes or `agentTower.chat.resources` values in editors on one machine, such as VS Code and VS Code Insiders, or on machines that share your home folder. Claude Code reads the work plan plugin from one copy that Agent Tower keeps for all editors on the machine. Each window makes its choice of token mode and `agentTower.chat.resources` value when it starts and when you change either one. The shared copy uses the most recent choice across all windows.

Editors that use the same `CODEX_HOME` share the `config.toml` entry, and the last editor to write it determines whether the skill is listed in new Codex conversations. Agent Tower writes or removes the entry according to the editor's settings when it starts Codex for that editor's conversations and again when you change the setting there.

The plugin accepts or refuses registration requests according to the most recent settings a window wrote to the work plan plugin's settings file, `config.json`, which the editors share. If your editors have different settings, the plugin can refuse requests from a conversation that has the `resources` skill or tool. A conversation can also lack the skill or tool while registration is on.


## See also

- [Archive and delete conversations](archive-and-delete.md)
- [Temporary conversations](temporary-conversations.md)
- [Conversations panel](conversations-panel.md)
- [Token costs](token-costs.md)
- [Settings and commands](settings.md)
