# Coming from another extension

Agent Tower replaces Claude Code Plus, Codex Plus and OpenCode Agent Plus, along with Agent Plus, which all three depend on. It brings your data and settings over from those extensions. If you're coming from the Claude Code or Codex extension, you can keep it installed alongside Agent Tower. For differences from your previous extension, see [Claude Code](claude.md), [Codex](codex.md) or [OpenCode](opencode.md#coming-from-opencode-agent-plus).

## What Agent Tower copies

Agent Tower checks only the extensions that run on the machine where it runs. It copies data and asks what to do with the old extensions on each machine. Over Remote - SSH, this happens on the remote machine, where the old extensions and their data are.

The first time Agent Tower starts on a machine where the old extensions left data, it backs up every folder it will read from or write to under `~/.agent-tower-migration/<time>/`. It then copies the work plans for Claude Code, Codex and OpenCode conversations, the [supervisors](supervisor.md)' records, the model and effort saved for each Claude Code conversation, and the old extensions' VS Code storage folders into its own folders.

The copy runs in a separate process at a lower priority, so you can keep using the window. Agent Tower does not change or delete the old extensions' own folders. The old extensions keep working while they are installed.

When the copy finishes, one notice tells you what Agent Tower copied and where it saved the backup. For example, it might report that it copied work plans for 2 Claude Code conversations and 1 Codex conversation.

![The notice that says what Agent Tower copied from the extensions it replaces and asks whether to uninstall them](../images/shots/migrate-notice.png)

OpenCode Agent Plus keeps its files in `~/.opencode-agent-plus` unless you set `OPENCODE_AGENT_PLUS_HOME` to another folder. Agent Tower copies OpenCode Agent Plus's work plans and the files its conversations saved from that folder, and it uses the copy of OpenCode that OpenCode Agent Plus downloaded there.

Agent Tower keeps its own chat page files in a separate folder because the two extensions use the same names for the OpenCode work plan plugin, locks and window records and would overwrite each other's files while both are installed. Agent Tower copies the files into its chat folder, `~/.agent-tower-chat` by default; to keep them outside your home folder too, set `AGENT_TOWER_CHAT_HOME` to the folder you want.

## Choose whether to keep the old extensions

If any old extensions are still installed and enabled where Agent Tower runs, the same notice names them. While they are installed, you see a second conversation list beside Agent Tower's in the activity bar. That list opens conversations in the Claude Code and Codex panels.

- **Uninstall Them** (**Uninstall It** for one extension) uninstalls the named extensions. Agent Tower uninstalls Agent Plus last because the others depend on it. A notice confirms removal and offers **Reload Window**. The extensions keep running until you reload.
- **Keep Them for Now** (**Keep It for Now** for one extension) leaves the extensions and `remote.SSH.defaultExtensions` as they are. Agent Tower stops warning you about those extensions in this VS Code profile.

If Settings Sync is on and syncs extensions in a local window, the notice also tells you that uninstalling the extensions here uninstalls them on your other machines signed in to the same account. You won't see that message if `settingsSync.ignoredExtensions` lists all of them. You won't see it in a remote window either, because Settings Sync does not sync extensions installed on a remote machine.

Remote - SSH installs the extensions listed in `remote.SSH.defaultExtensions` on every remote machine it connects to. If that list includes old extensions, choosing **Uninstall Them** also replaces those entries with `xnervwang.agent-tower`. The setting is in your user settings on the machine where the VS Code window runs. Agent Tower changes it there even from a remote window. If VS Code blocks the change, a warning tells you which entries to replace with `xnervwang.agent-tower`.

If none of the old extensions is installed but `remote.SSH.defaultExtensions` lists one or more, the notice explains that Remote - SSH installs them on every remote it connects to. Choose **Use Agent Tower There** to replace those entries with `xnervwang.agent-tower`, or **Leave It** (**Leave Them** for more than one) to keep the list as it is.

Agent Tower remembers your choice for this machine, so other windows won't ask again. If you close the notice without choosing, the next window asks.

## After the old extensions are gone

Agent Tower does not copy again while the old extensions are installed. The first time it starts after they are gone, it copies what they wrote since the first copy. It also updates any paths in files under `~/.agent-work-plan` that still point into the old extensions' folders. This is the last copy. For this check, a version of Claude Code Plus, Codex Plus or OpenCode Agent Plus that lists Agent Tower as a dependency counts as gone. For OpenCode Agent Plus, the last copy includes the OpenCode installation it downloaded; see [A copy downloaded with OpenCode Agent Plus](opencode.md#a-copy-downloaded-with-opencode-agent-plus).

## Old conversation links

Older replies and plans still contain conversation links that the old extensions' supervisors wrote as `vscode://xnervwang.claude-code-plus/open?session=<session id>`, with `&source=<source id>` added for Codex or OpenCode conversations.

If you click one in an Agent Tower chat page or in a plan's tab, Agent Tower opens the conversation. If you open one anywhere else, such as in a browser, another program or a document, VS Code routes it only to the extension whose id is in the address, so Agent Tower cannot receive it and VS Code asks whether to install the Claude Code Plus extension.

To open the conversation with Agent Tower from outside, change `xnervwang.claude-code-plus` to `xnervwang.agent-tower` and keep the rest of the address as it is, as in Agent Tower's own conversation links: `vscode://xnervwang.agent-tower/open?session=<session id>&source=<source id>`.

## If there is nothing to copy

If there is no data to copy, Agent Tower still warns you about any old extensions that are installed and enabled where it runs. The warning names them and explains that their second conversation list appears beside Agent Tower's in the activity bar and opens conversations in the Claude Code and Codex panels.

Choose **Uninstall Them** (**Uninstall It** for one) to uninstall the named extensions as described above. If removal fails, a warning shows VS Code's reason. Choose **Show in Extensions** to see the extension in the Extensions view.

Choose **Don't Show Again** to stop this profile's warning for the named extensions. If you install another of the old extensions later, Agent Tower warns you again. Each window shows the warning once. If you dismiss it without choosing, the next window warns you again.

## Your settings

If you used Claude Code Plus, Agent Tower copies your changed user settings to their chat page equivalents when it next starts: for example, `claudeCodePlus.show.timestamps` becomes `agentTower.chat.timestamps`, and `claudeCodePlus.show.toc` becomes `agentTower.chat.conversationNavigation`. Each setting is copied only once and only if you haven't set its chat page equivalent yourself, so later resets stay in place. Claude Code Plus keeps its own values. The settings of Codex Plus (`codexPlus.*`) are copied the same way, such as `codexPlus.skillsListBudget` to `agentTower.chat.codex.skillsListBudget`.

Agent Tower copies your changed OpenCode Agent Plus settings (`opencodeAgentPlus.*`) the same way, to settings of the same name under `agentTower.chat`: for example, `opencodeAgentPlus.bedrock.profile` becomes `agentTower.chat.bedrock.profile`.

In a Remote - SSH window, Agent Tower copies the OpenCode Agent Plus values for five machine settings (`opencode.path`, `opencode.askPermissions`, `opencode.environment`, `bedrock.profile` and `bedrock.region`) from VS Code's Remote settings to the matching `agentTower.chat` settings on that machine, once per machine; it copies values from your local user settings only in a local window. If more than one extension sets a shared chat setting such as the [plan bar](plan-bar.md) (`agentTower.chat.planBar`), Agent Tower uses the first value it finds in this order: Claude Code Plus, Codex Plus, OpenCode Agent Plus.

Each agent's chapter matches old settings to their Agent Tower equivalents and lists any that don't carry over.

## Coming from the Claude Code and Codex extensions

Agent Tower runs the `claude` or `codex` bundled with the corresponding extension if it's installed, and otherwise runs the first matching program on `PATH`. Agent Tower reads some settings from the Claude Code extension and none from the Codex extension. See [Claude Code](claude.md) and [Codex](codex.md) for the differences between Agent Tower's chat pages and the extensions' panels.

The Conversations sidebar lists your workspace's Claude Code and Codex conversations, including those you started in either extension's panel. Click a conversation to continue it in an Agent Tower chat page. A conversation can be open in only one place at a time. If the agent's own panel, a terminal or another VS Code window has it open, the chat tab tells you where. Close it there and [the conversation continues in the chat tab](chat.md#open-a-conversation).

When a window starts, VS Code may reopen conversations in Claude Code's panel or Codex's page, and Agent Tower cannot continue them while they're open there. The first time Agent Tower starts in such a window, it asks once for that workspace whether to open those conversations in Agent Tower. **Move to Agent Tower** closes those tabs, stopping any turns they're running, and opens each conversation in Agent Tower's chat page in the same editor group as its original tab.

## See also

- [Getting started](getting-started.md)
- [Claude Code](claude.md), [Codex](codex.md) and [OpenCode](opencode.md)
- [Uninstall](uninstall.md)
