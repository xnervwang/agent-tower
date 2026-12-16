# Coming from another extension

Agent Tower brings over your data and settings from the extensions it replaces: Claude Code Plus, Codex Plus, OpenCode Agent Plus and Agent Plus, which all three depend on. If you use the Claude Code or Codex extension, you can keep it installed alongside Agent Tower; for what stays the same and what changes for each agent, see [Claude Code](claude.md), [Codex](codex.md) and [OpenCode](opencode.md#coming-from-opencode-agent-plus).

## What Agent Tower copies

Agent Tower checks only extensions running on the same machine as it does. In a Remote - SSH window, this happens on the remote machine, where the old extensions and their data are.

The first time Agent Tower starts on a machine where the old extensions left data, it backs up every file and folder the migration writes to or removes. The backup is in `~/.agent-tower-migration/<time>/` and includes Agent Tower's own folders, the Claude Code and Codex settings and plugin files, and VS Code's settings files and extension storage folders. Agent Tower then copies these items into its own folders:

- Work plans for Claude Code, Codex and OpenCode conversations
- Records kept by the [supervisors](supervisor.md)
- The model and effort saved for each Claude Code conversation
- The old extensions' VS Code storage folders

The copy runs in a separate process at a lower priority, so you can keep working in the window. Agent Tower does not change or delete the old extensions' folders. The old extensions keep working while you have them installed.

OpenCode Agent Plus keeps its files in `~/.opencode-agent-plus` or the folder named by `OPENCODE_AGENT_PLUS_HOME`. Agent Tower copies the work plans and the files that OpenCode conversations saved there. It can also use the copy of OpenCode that OpenCode Agent Plus downloaded there.

Agent Tower keeps its chat pages' files in `~/.agent-tower-chat` or the folder named by `AGENT_TOWER_CHAT_HOME`. Both extensions use the same names for the OpenCode work plan plugin, its locks and its window records. With a shared folder, they would overwrite each other's files while both are installed.

When the copy finishes, a notice says what Agent Tower copied and where to find the backup. For example: `Agent Tower has copied over what the extensions it replaces kept on this machine: the work plans of 2 Claude Code and 1 Codex conversations. A backup of everything as it was is in ~/.agent-tower-migration/<time>.`

![The notice that says what Agent Tower copied from the extensions it replaces and asks whether to uninstall them](../images/shots/migrate-notice.png)

## Choose whether to keep the old extensions

The same notice names any old extensions still installed and enabled where Agent Tower runs. While they are installed, a second conversation list appears beside Agent Tower's in the activity bar. That list opens conversations in the Claude Code and Codex panels.

- **Uninstall Them** (**Uninstall It** for one extension) removes the extensions. Agent Tower uninstalls Agent Plus last because the others depend on it. A notice confirms the uninstall and offers **Reload Window**. Select **Reload Window** in the notice to stop the extensions; they keep running until you reload.
- Select **Keep Them for Now** (**Keep It for Now** for one extension) to leave the extensions and `remote.SSH.defaultExtensions` as they are. Agent Tower stops warning you about those extensions in this VS Code profile.

In a local window, if Settings Sync is on and syncs extensions, the notice warns that uninstalling the extensions here also uninstalls them on your other machines signed in to the same account. You won't see this warning if `settingsSync.ignoredExtensions` lists all of them or if you're in a remote window, where Settings Sync doesn't sync extensions installed on the remote machine.

Remote - SSH installs the extensions in `remote.SSH.defaultExtensions` on every remote machine it connects to. If the list includes old extensions, **Uninstall Them** also replaces those entries with `xnervwang.agent-tower`. Even from a remote window, Agent Tower changes this setting in your user settings on the machine where the VS Code window runs. If VS Code refuses the change, open `remote.SSH.defaultExtensions` in your user settings and replace the entries named in the warning with `xnervwang.agent-tower`.

If none of the old extensions is installed but `remote.SSH.defaultExtensions` lists one or more, the notice warns that Remote - SSH installs them on every remote machine it connects to. Select **Use Agent Tower There** to replace those entries with `xnervwang.agent-tower`, or **Leave It** (**Leave Them** for more than one) to keep the list.

Agent Tower remembers your choice for this machine, so other windows do not ask again. If you close the notice without choosing, the next window asks.

## After the old extensions are gone

Agent Tower does not copy again while the old extensions are installed. For this check, it treats Claude Code Plus, Codex Plus or OpenCode Agent Plus as gone if the installed release lists Agent Tower as a dependency.

The first time Agent Tower starts after the old extensions are gone, it copies what they wrote since the first copy. It also updates paths in files under `~/.agent-work-plan` that still point into the old extensions' folders. This is the last copy. For OpenCode Agent Plus, the last copy also takes the OpenCode it downloaded: [A copy downloaded with OpenCode Agent Plus](opencode.md#a-copy-downloaded-with-opencode-agent-plus).

## Old conversation links

Older replies and plans can contain links that the old extensions' supervisors wrote, such as `vscode://xnervwang.claude-code-plus/open?session=<session id>`. Links to Codex and OpenCode conversations also include `&source=<source id>`.

When you click one of these links in an Agent Tower chat page or a plan's tab, the conversation opens in Agent Tower. If you open it anywhere else, such as a browser, another program or a document, VS Code sends the link only to the extension whose ID is in the address. Agent Tower never receives the link, and VS Code asks whether to install Claude Code Plus.

To open the conversation in Agent Tower from outside, replace `xnervwang.claude-code-plus` with `xnervwang.agent-tower` and keep the rest of the address. With a source ID, the resulting link has the form `vscode://xnervwang.agent-tower/open?session=<session id>&source=<source id>`.

## If there is nothing to copy

Even if there is no data to copy, Agent Tower warns you about old extensions installed and enabled where it runs. The warning names them.

**Uninstall Them** works as described in [Choose whether to keep the old extensions](#choose-whether-to-keep-the-old-extensions). If an uninstall fails, a warning gives VS Code's reason. Select **Show in Extensions** to see that extension in the **Extensions** view.

Select **Don't Show Again** to stop the warning for those extensions in this profile. If you later install another of the old extensions, Agent Tower warns you again. Each window warns once, and if you close the warning without choosing, the next window warns again.

## Your settings

If you used Claude Code Plus, Agent Tower copies the user settings you changed to its own equivalents the next time it starts. For example, `claudeCodePlus.show.timestamps` becomes `agentTower.chat.timestamps`, and `claudeCodePlus.show.toc` becomes `agentTower.chat.conversationNavigation`. Agent Tower copies each setting once, and only if you have not set the Agent Tower setting yourself. A setting you later put back to its default stays there. Claude Code Plus keeps its own values.

Agent Tower copies `codexPlus.*` settings the same way. For example, `codexPlus.skillsListBudget` becomes `agentTower.chat.codex.skillsListBudget`. Each `opencodeAgentPlus.*` setting goes to the setting of the same name under `agentTower.chat`, so `opencodeAgentPlus.bedrock.profile` becomes `agentTower.chat.bedrock.profile`.

Five OpenCode settings apply to the machine: `opencode.path`, `opencode.askPermissions`, `opencode.environment`, `bedrock.profile` and `bedrock.region`. In a Remote - SSH window, Agent Tower copies the OpenCode Agent Plus values from that machine's Remote settings to the matching `agentTower.chat` settings there, once per machine. It copies these values from your local user settings only in a local window.

If more than one old extension set a value for a setting the chat pages share, such as the [plan bar](plan-bar.md) (`agentTower.chat.planBar`), Agent Tower uses the first value it finds. It checks Claude Code Plus first, then Codex Plus, then OpenCode Agent Plus.

Each agent's chapter lists its old settings, what each became, and the ones that are not carried over.

## Coming from the Claude Code and Codex extensions

If you have the Claude Code or Codex extension installed, Agent Tower runs the `claude` or `codex` program that comes with that extension. Otherwise, it looks for the program elsewhere, starting with `PATH`. Agent Tower reads some Claude Code extension settings and no Codex extension settings. For differences between Agent Tower chat pages and the extensions' panels, see [Claude Code](claude.md) and [Codex](codex.md).

The **Conversations** sidebar lists this workspace's Claude Code and Codex conversations, including those you started in either extension's panel. Select a conversation to continue it in an Agent Tower chat page.

A conversation can be open in only one place at a time. If the agent's own panel, a terminal or another VS Code window has it open, the chat tab says so. Close the conversation where it is open, then select **Retry** to [open the conversation in the chat tab](chat.md#open-a-conversation). If a Claude Code chat tab can tell where the conversation is open, it opens the conversation automatically once you close it there.

When a window starts, VS Code may reopen conversations in Claude Code's panel or Codex's page. Agent Tower cannot continue them while they are open there. Agent Tower asks whether you want to open those conversations in Agent Tower once per workspace, the first time it starts in a window where VS Code has reopened them.

Select **Move to Agent Tower** to close those tabs. This stops any turns they are running and opens each conversation in an Agent Tower chat page in the same editor group as its original tab. Select **Cancel** in the dialog to leave the conversations where they are.

## See also

- [Getting started](getting-started.md)
- [Claude Code](claude.md), [Codex](codex.md) and [OpenCode](opencode.md)
- [Uninstall](uninstall.md)
