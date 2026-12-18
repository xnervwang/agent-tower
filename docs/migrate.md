# Coming from another extension

Agent Tower brings over your data and settings from the extensions it replaces: Claude Code Plus, Codex Plus, OpenCode Agent Plus and Agent Plus, which all three depend on. If you use the Claude Code or Codex extension, you can keep it installed alongside Agent Tower; for what changes for each agent, see [Claude Code](claude.md), [Codex](codex.md) and [OpenCode](opencode.md#coming-from-opencode-agent-plus).

## What Agent Tower copies

Agent Tower checks only extensions running on the same machine as it does. In a Remote - SSH window, this happens on the remote machine, where the old extensions and their data are.

The first time Agent Tower starts on a machine where the old extensions left data, it backs up every file and folder the migration writes to or removes. The backup is in `~/.agent-tower-migration/<time>/` and includes Agent Tower's own folders, the Claude Code and Codex settings and plugin files, and VS Code's settings files and extension storage folders. Agent Tower then copies these items into its own folders:

- Work plans for Claude Code, Codex and OpenCode conversations
- Records kept by the [supervisors](supervisor.md)
- The model and effort saved for each Claude Code conversation
- The old extensions' VS Code storage folders

The copy runs in a separate process at a lower priority, so you can keep working in the window. Agent Tower does not change or delete the old extensions' folders, and the extensions keep working while you have them installed.

OpenCode Agent Plus keeps its files in `~/.opencode-agent-plus` or the folder named by `OPENCODE_AGENT_PLUS_HOME`. Agent Tower copies the work plans and the files that OpenCode conversations saved there. It can also use the copy of OpenCode that OpenCode Agent Plus downloaded.

Agent Tower keeps its chat pages' files in `~/.agent-tower-chat`, or in `AGENT_TOWER_CHAT_HOME` if you set it. Both extensions use the same names for the OpenCode work plan plugin, its locks and its window records. With a shared folder, they would overwrite each other's files while both are installed.

When the copy finishes, a notice like this one appears: `Agent Tower has copied over what the extensions it replaces kept on this machine: the work plans of 2 Claude Code and 1 Codex conversations. A backup of everything as it was is in ~/.agent-tower-migration/<time>.`

![The notice that says what Agent Tower copied from the extensions it replaces and asks whether to uninstall them](../images/shots/migrate-notice.png)

## Choose whether to keep the old extensions

The same notice names any old extensions still installed and enabled where Agent Tower runs, whatever release of them is installed. While a full release of Agent Plus is installed, a second conversation list appears beside Agent Tower's in the activity bar. That list opens conversations in the Claude Code and Codex panels. The last releases of the old extensions only undo what earlier releases changed outside their own folders, and the notice says nothing about a second list for them.

- **Uninstall Them** (**Uninstall It** for one extension) removes the extensions. Agent Tower uninstalls Agent Plus last because the others depend on it. A notice confirms the uninstall; select **Reload Window** in it to stop the extensions.
- Select **Keep Them for Now** (**Keep It for Now** for one extension) to leave the extensions and `remote.SSH.defaultExtensions` as they are. Agent Tower stops warning you about those releases of the extensions in this VS Code profile. If one of them is later updated to another release, Agent Tower warns you about it once more.

In a local window, if Settings Sync is on and syncs extensions, the notice warns that uninstalling the extensions here also uninstalls them on your other machines signed in to the same account. You won't see this warning if `settingsSync.ignoredExtensions` lists all of them or if you're in a remote window, where Settings Sync doesn't sync extensions installed on the remote machine.

Remote - SSH installs the extensions in `remote.SSH.defaultExtensions` on every remote machine it connects to. If the list includes old extensions, **Uninstall Them** also replaces those entries with `xnervwang.agent-tower`. Even in a remote window, Agent Tower changes this setting in the user settings of your local machine. If VS Code refuses the change, open `remote.SSH.defaultExtensions` in your user settings and replace the entries named in the warning with `xnervwang.agent-tower`.

If none of the old extensions is installed but `remote.SSH.defaultExtensions` lists one or more, the notice names them. Select **Use Agent Tower There** to replace those entries with `xnervwang.agent-tower`, or **Leave It** (**Leave Them** for more than one) to keep the list.

Agent Tower remembers your choice for this machine, so other windows do not ask again. If you close the notice without choosing, the next window asks.

## After the old extensions are gone

Agent Tower does not copy again while the old extensions are installed. For this check, it treats Claude Code Plus, Codex Plus or OpenCode Agent Plus as gone if the installed release lists Agent Tower as a dependency.

When Agent Tower next starts, it makes a final copy of the data they wrote after the first copy. It also updates paths in files under `~/.agent-work-plan` that still point into the old extensions' folders. If OpenCode Agent Plus downloaded OpenCode for you, Agent Tower also copies the program (see [A copy downloaded with OpenCode Agent Plus](opencode.md#a-copy-downloaded-with-opencode-agent-plus)).

## Hide the Claude Code and Codex buttons

You can hide the Claude Code icon in the activity bar and the Claude Code and Codex buttons at the top right of an editor. You do this yourself because VS Code doesn't let Agent Tower hide another extension's icon or buttons.

- Right-click the Claude Code icon in the activity bar and choose **Hide 'Claude Code'**.
- Right-click each button at the top right of an editor and choose the **Hide** item that names it, such as **Hide 'Claude Code: Open'** or **Hide 'Open Codex Sidebar'**.

VS Code remembers what you hide in this profile across window reloads. The extensions stay installed, and Agent Tower still runs [their `claude` and `codex` programs](#coming-from-the-claude-code-and-codex-extensions).

To show the icon again, right-click the activity bar and select **Claude Code**. For an editor button, right-click another button at the top right and select the hidden button's name. **View: Reset All Menus** in the Command Palette restores all hidden items across all menus.

After the final copy, Agent Tower shows a notice once per VS Code profile. You see it only if Agent Tower brought over data from the old extensions on this machine and the Claude Code extension or the Codex extension is installed where Agent Tower runs. The notice names only installed extensions and explains how to hide their controls. **Learn More** opens this section.

## Old conversation links

Older replies and plans can contain links that the old extensions' supervisors wrote, such as `vscode://xnervwang.claude-code-plus/open?session=<session id>`. Links to Codex and OpenCode conversations also include `&source=<source id>`.

When you click one of these links in an Agent Tower chat page or a plan's tab, the conversation opens in Agent Tower. If you open it anywhere else, such as a browser or a document, VS Code sends the link only to the extension whose ID is in the address, and asks whether to install Claude Code Plus.

To open the conversation from outside, replace `xnervwang.claude-code-plus` with `xnervwang.agent-tower` and keep the rest of the address.

## If there is nothing to copy

Agent Tower shows a warning that names the old extensions installed and enabled where it runs.

**Uninstall Them** works as it does [after a copy](#choose-whether-to-keep-the-old-extensions). If an uninstall fails, a warning shows the error VS Code reported. **Show in Extensions** opens that extension in the **Extensions** view.

Select **Don't Show Again** to stop the warning for those releases of the extensions in this profile. Installing another of the old extensions, or another release of one, brings the warning back. Each window shows it once; if you close it without choosing, the next window shows it again.

## Your settings

If you used Claude Code Plus, Agent Tower copies the user settings you changed to its own equivalents the next time it starts. For example, `claudeCodePlus.show.timestamps` becomes `agentTower.chat.timestamps`, and `claudeCodePlus.show.toc` becomes `agentTower.chat.conversationNavigation`. Agent Tower copies each setting once, and only if you have not set its new setting yourself. A setting you later put back to its default stays there, and Claude Code Plus keeps its own values.

Agent Tower copies `codexPlus.*` settings the same way: `codexPlus.skillsListBudget` becomes `agentTower.chat.codex.skillsListBudget`. Each `opencodeAgentPlus.*` setting goes to the setting of the same name under `agentTower.chat`. Each of Agent Plus's own settings goes to the setting of the same name under `agentTower`: `agentPlus.tokenMode` becomes `agentTower.tokenMode`, and `agentPlus.sessions.archiveAfterDays` becomes `agentTower.sessions.archiveAfterDays`.

If you're switching from Agent Plus to Agent Tower, all 22 Agent Plus commands have the same names in Agent Tower except for the prefix: `agentPlus.` becomes `agentTower.`. The same change applies to the context keys your Agent Plus keyboard shortcuts use in `when` clauses.

When Agent Tower copies data from the extensions it replaces, it also checks each `keybindings.json` in the VS Code user folders on that machine, for the default profile and each additional profile. In any shortcut that names an Agent Plus command or context key, Agent Tower replaces `agentPlus.` with `agentTower.` wherever it appears in the command, the `when` clause, or the command's arguments. It leaves comments, other shortcuts, and files with no matching shortcuts unchanged. The backup in `~/.agent-tower-migration/<time>/` contains the original version of each changed file. The notice about what Agent Tower copied includes the number of shortcuts it changed.

If Agent Tower finished copying your data before it included this step (for example, with Agent Tower 1.1.0), it updates your shortcuts once at its next start, saves the original files in a separate backup under `~/.agent-tower-migration/`, and shows a notice with the number of shortcuts it changed.

In a Remote - SSH window, Agent Tower runs on the remote machine and cannot read or change the keyboard shortcuts file on your computer. It shows a notice about this once per remote machine. To update those shortcuts on your computer, run **Preferences: Open Keyboard Shortcuts (JSON)** and replace `agentPlus.` with `agentTower.` in the affected shortcuts.

Five OpenCode settings apply to the machine: `opencode.path`, `opencode.askPermissions`, `opencode.environment`, `bedrock.profile` and `bedrock.region`. In a Remote - SSH window, Agent Tower copies the OpenCode Agent Plus values to the matching `agentTower.chat` settings once per machine. Both sets of settings are in the remote machine's Remote settings. It copies these values from your local user settings only in a local window.

If more than one old extension set a value for a setting the chat pages share, such as the [plan bar](plan-bar.md) (`agentTower.chat.planBar`), Agent Tower uses the first value it finds. It checks Claude Code Plus first, then Codex Plus, then OpenCode Agent Plus.

Each agent's chapter lists its old settings, what each became, and the ones that are not carried over.

## Coming from the Claude Code and Codex extensions

If you have the Claude Code or Codex extension installed, Agent Tower runs the `claude` or `codex` program that comes with that extension. Otherwise, it looks for the program elsewhere, starting with `PATH`. Agent Tower reads some of the Claude Code extension's settings but none of the Codex extension's. For differences between Agent Tower chat pages and the extensions' panels, see [Claude Code](claude.md) and [Codex](codex.md).

The **Conversations** sidebar lists this workspace's Claude Code and Codex conversations, including those you started in either extension's panel. Select a conversation to continue it in an Agent Tower chat page.

A conversation can be open in only one place at a time. If the agent's own panel, a terminal or another VS Code window has it open, the chat tab says so. Close it there, then select **Retry** to [open the conversation in the chat tab](chat.md#open-a-conversation). If a Claude Code chat tab can identify which panel, terminal or window has the conversation, the tab opens it automatically when you close it there.

When a window starts, VS Code may reopen conversations in Claude Code's panel or Codex's page. The first time Agent Tower starts in such a window, it asks `Open these conversations in Agent Tower?` The prompt shows how many conversations are open and how many are running a turn. You see this prompt once per workspace, with one exception.

While the extensions Agent Tower replaces (Claude Code Plus, Codex Plus, OpenCode Agent Plus and Agent Plus) are installed, opening conversations from their list opens tabs in Claude Code's panel or Codex's page. Those tabs can be open after Agent Tower has already asked.

If Agent Tower started at least once in the workspace while one of those extensions was installed, it asks one more time at the first window start after you uninstall or disable those extensions. This includes a workspace where Agent Tower 1.1.0 asked while they were installed, if they were on the machine when Agent Tower first started there. After that second question, Agent Tower does not ask again on startup.

Select **Move to Agent Tower** to close those tabs. This stops any turns they are running and opens each conversation in an Agent Tower chat page in the same editor group as its original tab. **Cancel** leaves them where they are.

If Agent Tower cannot tell which conversation a Claude Code tab holds, that tab stays where it is. A notification names the tab and tells you to close it there and open the conversation from Agent Tower's list.

In a trusted workspace, you can run **Agent Tower: Move Conversations from Claude Code's Panel and Codex's Page** from the Command Palette at any time. It asks the same question about the conversation tabs open in Claude Code's panel or Codex's page in this window, whether or not Agent Tower has asked before.

If no such tab is open, the command shows `There is nothing to move: no conversation is open in Claude Code's panel or Codex's page in this window.`

## See also

- [Getting started](getting-started.md)
- [Claude Code](claude.md), [Codex](codex.md) and [OpenCode](opencode.md)
- [Uninstall](uninstall.md)
