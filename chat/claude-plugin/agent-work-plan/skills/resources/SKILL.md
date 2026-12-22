---
name: resources
description: Load when you make a file, folder or git worktree on this machine that should go when this conversation is deleted, or when you hand such work to another conversation.
version: 1.0.0
tags: [conversation, cleanup, agent-tower]
---
<!-- Source: agent-tower shared/plugin/skills/resources/SKILL.md; sync-shared.js copies it, so edit it there. -->

# Register what this conversation made

When the user deletes this conversation in Agent Tower, Agent Tower lists its scratch folder and the files, folders and git worktrees you registered. It removes the items the user leaves ticked. Registering a path does not remove it. It stays until the conversation is deleted or the user removes the item from the Resources view.

Agent Tower ticks these items by default: the scratch folder, a registered worktree that git still lists, and a registered file or folder inside the temporary folder. For each item, all three conditions must hold: it is unchanged, it was created on this machine and no other conversation holds it. Deleting a temporary conversation removes only the items ticked by default. The same rule applies when Agent Tower automatically deletes an archived conversation from the list.

## What to register

Register a path right after you make it if it belongs to this conversation's work and nothing else will need it once the conversation is gone:

- a file or folder you made inside the temporary folder, such as a copy of a repository, test data or build output;
- a git worktree you added for this work;
- any other file or folder you made for this work alone.

Do not register anything the user asked you to make for them, project files you changed or anything that was there before you started. Skip the scratch folder. Agent Tower already lists it.

The command refuses paths that do not exist. It also refuses:

- a file system root, the home folder or the temporary folder itself;
- the working folder or any folder above it;
- a repository's main work tree;
- the conversation's scratch folder or any folder above it;
- Agent Tower's folders for plans and registrations.

Register a git worktree with the kind `worktree`. Agent Tower uses `git worktree remove`, which keeps the worktree if it has changes or untracked files. Removing the worktree keeps its branch.

## How to register

Run `hooks/resources.js` from the plugin folder two levels above the base directory this skill was loaded from. Start
it as the row command in the injected block starts Node, with everything in front of the path of `plan-row.js` there in
place of `node` below, and give it the plan file path from that block first, whether or not the plan file exists yet.
In PowerShell, when those words start with `$env:ELECTRON_RUN_AS_NODE='1';`, put that statement first, on a line of its own.

```bash
node <plugin folder>/hooks/resources.js <plan file> add /tmp/repro-data --note "data for the repro"
node <plugin folder>/hooks/resources.js <plan file> add <worktree path> --kind worktree
node <plugin folder>/hooks/resources.js <plan file> drop <path>
node <plugin folder>/hooks/resources.js <plan file> list
node <plugin folder>/hooks/resources.js <plan file> share <key> [<path> ...] [--move]
```

`--kind` is guessed as `file` or `dir` when you leave it out; a worktree needs `--kind worktree`. `drop` only stops
registering a path and leaves it on disk. `share` without paths shares every registered path.

## Handing work to another conversation

When another conversation takes over the work, share the paths with it. Both conversations then hold the paths, so deleting either conversation keeps them for the other. Use the move option if only the other conversation should hold them. Identify the other conversation by its key: a Claude Code session id, `codex:<thread id>` or `opencode:<session id>`.

## What the answer means

If the answer lists the path and its kind, the path is registered. If the command refuses the path, it gives the reason in one sentence and registers nothing. Do not try a folder above it. If the answer says registration is switched off, nothing is registered. Leave it switched off and mention what you made in your reply if the user should know.
