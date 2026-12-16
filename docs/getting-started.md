# Getting started

Agent Tower is an extension for VS Code and for editors that install extensions from Open VSX. It runs Claude Code, Codex and OpenCode conversations in its own [chat pages](chat.md). You can start a conversation from the Conversations sidebar and open its chat page as an editor tab or in the sidebar. Use the Work plan view to follow the plan of the conversation in front and the Conversations panel to answer questions from the plan.

## What you need

- VS Code 1.96 or later on Linux, macOS or Windows. A few features work only on Linux, such as finding the commands a conversation left running detached: see [Known limits](known-limits.md#only-on-linux).
- The program of each agent you use: OpenCode, `claude` or `codex`.
- For the work plan, Python 3.7 or later on the machine where the agent runs. On Windows, Agent Tower can download a copy for you.
- If you use Remote-SSH, install Agent Tower on the remote machine, and the extension that uses it if you have one. They run there.

## Install

Install Agent Tower from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=xnervwang.agent-tower) or [Open VSX](https://open-vsx.org/extension/xnervwang/agent-tower). In a trusted workspace it starts its chat pages, and its [views](#what-you-see-after-installing) list conversations from those pages. In Restricted Mode the views show, and the chat pages wait until you trust the workspace.

You can also install Agent Tower from the command line with `code --install-extension xnervwang.agent-tower`.

If you install from `.vsix` files, start with Agent Tower, then the extension that uses it. To build a `.vsix` file, follow [the build instructions](../CONTRIBUTING.md).

## What you see after installing

Agent Tower adds two activity bar icons, two tabs in the bottom panel and three status bar entries.

| Where | What | Chapter |
| --- | --- | --- |
| Activity bar | **Agent Tower - Conversations**: the conversations of every agent in one list | [Conversations sidebar](conversations.md) |
| Activity bar | **Agent Tower**: the Work plan view, with the plan of the conversation in front, the one you last brought to the front in a tab or an agent's sidebar | [Work plan](work-plan.md) |
| Bottom panel | The **Conversations** tab, with the Conversations and Answer views | [Conversations panel](conversations-panel.md) |
| Bottom panel | The **Supervisor** tab, where you choose the conversations a supervisor manages | [Supervisor panel](supervisor.md) |
| Status bar | `Conversations 2` (running conversations), or `1 conversation needs you` | [Notifications and the status bar](notifications.md) |
| Status bar | The token mode, for example `All` | [Token costs](token-costs.md) |
| Status bar | **Agent Tower**, which runs **Open**: back to the chat tab you used last, or to the chat sidebar while `agentTower.chat.preferredLocation` is `sidebar` | [Chat pages](chat.md#commands) |
| Above the message box of each chat page | The plan bar | [Plan bar](plan-bar.md) |

On first start, you may see two or three notices. One asks you to [choose a token mode](token-costs.md#the-first-time). The other asks whether to [raise VS Code's request limit](request-limit.md). If you used the extensions Agent Tower replaces, a third says what it [copied from them](#moving-from-claude-code-plus-codex-plus-and-opencode-agent-plus).

## Moving from Claude Code Plus, Codex Plus and OpenCode Agent Plus

Agent Tower replaces Claude Code Plus, Codex Plus, OpenCode Agent Plus, and Agent Plus, which the other three depend on. Agent Tower checks only the extensions that run on the machine where it runs. It copies data and asks what to do with the old extensions on each machine. Over Remote - SSH, this happens on the remote machine, where the old extensions and their data are.

### What Agent Tower copies

The first time Agent Tower starts on a machine where the old extensions left data, it backs up every folder it will read from or write to under `~/.agent-tower-migration/<time>/`. It then copies the work plans for Claude Code, Codex and OpenCode conversations, the supervisors' records, the model and effort saved for each Claude Code conversation, and the old extensions' VS Code storage folders into its own folders.

The copy runs in a separate process at a lower priority, so you can keep using the window. Agent Tower does not change or delete the old extensions' own folders. The old extensions keep working while they are installed.

When the copy finishes, one notice tells you what Agent Tower copied and where it saved the backup. For example, it might report that it copied work plans for 2 Claude Code conversations and 1 Codex conversation.

OpenCode Agent Plus keeps its files in `~/.opencode-agent-plus` unless you set `OPENCODE_AGENT_PLUS_HOME` to another folder. Agent Tower copies OpenCode Agent Plus's work plans and the files its conversations saved from that folder, and it uses the copy of OpenCode that OpenCode Agent Plus downloaded there.

Agent Tower keeps its own chat page files in a separate folder because the two extensions use the same names for the OpenCode work plan plugin, locks and window records and would overwrite each other's files while both are installed. Agent Tower copies the files into its chat folder, `~/.agent-tower-chat` by default; to keep them outside your home folder too, set `AGENT_TOWER_CHAT_HOME` to the folder you want.

### Choose whether to keep the old extensions

If any old extensions are still installed and enabled where Agent Tower runs, the same notice names them. While they are installed, you see a second conversation list beside Agent Tower's in the activity bar. That list opens conversations in the Claude Code and Codex panels.

- **Uninstall Them** (**Uninstall It** for one extension) uninstalls the named extensions. Agent Tower uninstalls Agent Plus last because the others depend on it. A notice confirms removal and offers **Reload Window**. The extensions keep running until you reload.
- **Keep Them for Now** (**Keep It for Now** for one extension) leaves the extensions and `remote.SSH.defaultExtensions` as they are. Agent Tower stops warning you about those extensions in this VS Code profile.

If Settings Sync is on and syncs extensions in a local window, the notice also tells you that uninstalling the extensions here uninstalls them on your other machines signed in to the same account. You won't see that message if `settingsSync.ignoredExtensions` lists all of them. You won't see it in a remote window either, because Settings Sync does not sync extensions installed on a remote machine.

Remote - SSH installs the extensions listed in `remote.SSH.defaultExtensions` on every remote machine it connects to. If that list includes old extensions, choosing **Uninstall Them** also replaces those entries with `xnervwang.agent-tower`. The setting is in your user settings on the machine where the VS Code window runs. Agent Tower changes it there even from a remote window. If VS Code blocks the change, a warning tells you which entries to replace with `xnervwang.agent-tower`.

If none of the old extensions is installed but `remote.SSH.defaultExtensions` lists one or more, the notice explains that Remote - SSH installs them on every remote it connects to. Choose **Use Agent Tower There** to replace those entries with `xnervwang.agent-tower`, or **Leave It** (**Leave Them** for more than one) to keep the list as it is.

Agent Tower remembers your choice for this machine, so other windows won't ask again. If you close the notice without choosing, the next window asks.

### After the old extensions are gone

Agent Tower does not copy again while the old extensions are installed. The first time it starts after they are gone, it copies what they wrote since the first copy. It also updates any paths in files under `~/.agent-work-plan` that still point into the old extensions' folders. This is the last copy. For this check, a version of Claude Code Plus, Codex Plus or OpenCode Agent Plus that lists Agent Tower as a dependency counts as gone.

Older replies and plans still contain conversation links that the old extensions' supervisors wrote as `vscode://xnervwang.claude-code-plus/open?session=<session id>`, with `&source=<source id>` added for Codex or OpenCode conversations. If you click one in an Agent Tower chat page or in a plan's tab, Agent Tower opens the conversation. If you open one anywhere else, such as in a browser, another program or a document, VS Code routes it only to the extension whose id is in the address, so Agent Tower cannot receive it and VS Code asks whether to install the missing Claude Code Plus extension. To open the conversation with Agent Tower from outside, change `xnervwang.claude-code-plus` to `xnervwang.agent-tower` and keep the rest of the address as it is, as in Agent Tower's own conversation links: `vscode://xnervwang.agent-tower/open?session=<session id>&source=<source id>`.

### If there is nothing to copy

If there is no data to copy, Agent Tower still warns you about any old extensions that are installed and enabled where it runs. The warning names them and explains that their second conversation list appears beside Agent Tower's in the activity bar and opens conversations in the Claude Code and Codex panels.

Choose **Uninstall Them** (**Uninstall It** for one) to uninstall the named extensions as described above. If removal fails, a warning shows VS Code's reason. Choose **Show in Extensions** to see the extension in the Extensions view.

Choose **Don't Show Again** to stop this profile's warning for the named extensions. If you install another of the old extensions later, Agent Tower warns you again. Each window shows the warning once. If you dismiss it without choosing, the next window warns you again.

## Start your first conversation

Use the New bar in the **Conversations** sidebar to [start a conversation](conversations.md#start-a-conversation) in a tab or in the sidebar. When the agent has work to record, it writes a plan you can follow in the [**Work plan** view](work-plan.md).

If the plan asks you a question, you can [answer it in the **Conversations** panel](conversations-panel.md#answer-a-question). The [status bar count](notifications.md) shows how many conversations need you.

## Check that it works

Run **Agent Tower: Show Status** to see the report in the **Agent Tower** output channel:

- Agent Tower version and the protocol version it uses with the extensions that use it
- VS Code's trust status for the workspace
- Extensions that use Agent Tower and their versions
- Token mode and what it adds to the agent's context, with a line for Codex conversations that names whose work plan plugin they have
- Paths to the folders where windows pass answers and messages to each other
- Conversation in front
- Each registered agent, with the extension that registers it and where its plans are
- Project shown in the **Conversations** sidebar, and whether the sidebar archives and deletes conversations on its own in this window
- For Claude Code: the claude program, where it was found, and whether its version is the one Agent Tower was checked with, a newer one or one to update
- For Codex: the codex program, each channel's app-server, the work plan plugin in each `CODEX_HOME`, wake-ups and commands left running, then who looks after the work plan plugin, what to fix first, the Python for its hooks and the plans folder


## Updates

VS Code updates Agent Tower like any other extension.

Your window keeps running the version of Agent Tower it starts with until you reload it. In a trusted workspace, if your window still runs an older version of Agent Tower, you see this notice once for each newer version installed, with a **Reload Window** button: `Agent Tower <new> is installed. Reload the window once to start it; until then this window runs <old>.`

If an extension needs a newer version, you see the warning `<extension> needs a newer Agent Tower: ... Its conversations stay out of the work plan views until Agent Tower is updated.` Select **Update Agent Tower** to install the newest release from the Visual Studio Marketplace (Open VSX in other editors). If the button cannot install the release, it opens the Agent Tower page and gives you the reason.

## See also

- [Known limits](known-limits.md)
- [Uninstall](uninstall.md)
- [FAQ](faq.md)
