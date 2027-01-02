# Coming from another extension

Agent Tower brings over your data and settings from the extensions it replaces: Claude Code Plus, Codex Plus, OpenCode Agent Plus and Agent Plus, which all three depend on. If you use the Claude Code or Codex extension, you can keep it installed alongside Agent Tower; for what changes for each agent, see [Claude Code](claude.md), [Codex](codex.md) and [OpenCode](#opencode-agent-plus).

## What Agent Tower copies

Agent Tower checks only extensions running on the same machine as it does. In a Remote - SSH window, this happens on the remote machine, where the old extensions and their data are.

The first time Agent Tower starts on a machine where the old extensions left data, it backs up every file and folder the migration writes to or removes. The backup is in `~/.agent-tower-migration/<time>/` and includes Agent Tower's own folders, the Claude Code and Codex settings and plugin files, and VS Code's settings files and extension storage folders. Agent Tower then copies these items into its own folders:

- Work plans for Claude Code, Codex and OpenCode conversations
- Records kept by the [supervisors](supervisor.md)
- The model and effort saved for each Claude Code conversation
- The old extensions' VS Code storage folders

Agent Tower keeps its conversation records in two folders on your machine: `~/.agent-tower/engines/claude` for Claude Code and `~/.agent-tower/engines/codex` for Codex. All VS Code windows and profiles share these folders with the Agent Tower background process that runs conversations. The records include the model, effort and permission mode you chose for each Claude Code conversation, which conversations you started from Agent Tower, and the approval mode you chose for new Codex conversations.

Agent Tower copies the old extensions' Claude Code and Codex records directly into these folders. These include Agent Plus's files from its storage folder in each VS Code profile and from `~/.agent-plus/engines`, along with the model and effort Claude Code Plus saved for each conversation. The copy adds only missing entries and files. Existing conversation entries stay unchanged, including entries for Claude Code or Codex conversations you opened in Agent Tower before the copy finished. A model you chose in Agent Tower before the copy ran stays selected. If Agent Tower already has a file, it keeps it even if the old extension's copy is newer. The rest of Agent Plus's VS Code storage folder goes into Agent Tower's storage folder in the same profile.

The copy runs in a separate process at a lower priority, so you can keep working in the window. Agent Tower does not change or delete the old extensions' folders, and the extensions keep working while you have them installed.

OpenCode Agent Plus keeps its files in `~/.opencode-agent-plus` or the folder named by `OPENCODE_AGENT_PLUS_HOME`. Agent Tower copies the work plans and the files that OpenCode conversations saved there. It can also use the copy of OpenCode that OpenCode Agent Plus downloaded.

Agent Tower keeps its chat pages' files in `~/.agent-tower-chat`, or in `AGENT_TOWER_CHAT_HOME` if you set it. Both extensions use the same names for the OpenCode work plan plugin, its locks and its window records. With a shared folder, they would overwrite each other's files while both are installed.

When the copy finishes, a notice like this one appears: `Agent Tower has copied over what the extensions it replaces kept on this machine: the work plans of 2 Claude Code and 1 Codex conversations. A backup of everything as it was is in ~/.agent-tower-migration/<time>.`

The notice counts only the conversation work plans that Agent Tower copied. The old extensions recorded a name for every conversation they listed, with or without a plan, and Agent Tower copies those names as well. Conversations that got only a name have their own count, such as `the names of 40 conversations`.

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

Agent Tower does not copy again while the old extensions are installed, whichever release of them is installed. Their last releases depend on Agent Tower and count as installed too, so Agent Tower asks you once to uninstall them.

When Agent Tower next starts, it makes a final copy of the data they wrote after the first copy. It also updates paths in files under `~/.agent-work-plan` that still point into the old extensions' folders. If OpenCode Agent Plus downloaded OpenCode for you, Agent Tower also copies the program (see [A copy downloaded with OpenCode Agent Plus](#a-copy-downloaded-with-opencode-agent-plus)).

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

Agent Tower shows a warning that names the old extensions installed and enabled where it runs. If you install Agent Tower and an old extension together on a machine where that extension has no data yet, you also see this warning. It ends with `Uninstalling them deletes no conversation: the agents keep their conversations themselves.` for more than one extension or `Uninstalling it deletes no conversation: the agents keep their conversations themselves.` for one. Agent Tower does not copy the files that OpenCode Agent Plus writes for itself when it starts: its work plan settings (`plans/config.json`) and its window records (`plans/windows/`).

**Uninstall Them** works as it does [after a copy](#choose-whether-to-keep-the-old-extensions). If an uninstall fails, a warning shows the error VS Code reported. **Show in Extensions** opens that extension in the **Extensions** view.

Select **Don't Show Again** to stop the warning for those releases of the extensions in this profile. Installing another of the old extensions, or another release of one, brings the warning back. Each window shows it once; if you close it without choosing, the next window shows it again.

## Your settings

If you used Claude Code Plus, Agent Tower copies the user settings you changed to its own equivalents the next time it starts. For example, `claudeCodePlus.show.timestamps` becomes `agentTower.chat.timestamps`, and `claudeCodePlus.show.toc` becomes `agentTower.chat.conversationNavigation`. Agent Tower copies each setting once, and only if you have not set its new setting yourself. A setting you later put back to its default stays there, and Claude Code Plus keeps its own values.

Agent Tower copies `codexPlus.*` settings the same way: `codexPlus.skillsListBudget` becomes `agentTower.chat.codex.skillsListBudget`. Each `opencodeAgentPlus.*` setting, with [two exceptions](#your-opencode-agent-plus-settings), goes to the setting of the same name under `agentTower.chat`. Each `agentPlus.*` setting goes to the setting of the same name under `agentTower`: `agentPlus.tokenMode` becomes `agentTower.tokenMode`.

If you're switching from Agent Plus to Agent Tower, all 22 Agent Plus commands have the same names in Agent Tower except for the prefix: `agentPlus.` becomes `agentTower.`. The same change applies to the context keys your Agent Plus keyboard shortcuts use in `when` clauses.

When Agent Tower copies data from the extensions it replaces, it also checks each `keybindings.json` in the VS Code user folders on that machine, for the default profile and each additional profile. In any shortcut that names an Agent Plus command or context key, Agent Tower replaces `agentPlus.` with `agentTower.` wherever it appears in the command, the `when` clause, or the command's arguments. If Agent Plus is still installed, the changed shortcuts run Agent Tower's commands, not Agent Plus's. It leaves comments, other shortcuts, and files with no matching shortcuts unchanged. The backup in `~/.agent-tower-migration/<time>/` contains the original version of each changed file. The notice about what Agent Tower copied includes the number of shortcuts it changed.

If Agent Tower finished copying your data before it included this step (for example, with Agent Tower 1.1.0), it updates your shortcuts once at its next start, saves the original files in a separate backup under `~/.agent-tower-migration/`, and shows a notice with the number of shortcuts it changed.

In a Remote - SSH window, Agent Tower runs on the remote machine and cannot read or change the keyboard shortcuts file on your computer. It shows a notice about this once per remote machine. The **Open Keyboard Shortcuts (JSON)** button on the notice opens the shortcuts file on your computer. The **Preferences: Open Keyboard Shortcuts (JSON)** command opens the same file. In the affected shortcuts, replace `agentPlus.` with `agentTower.`.

Five OpenCode settings apply to the machine: `opencode.path`, `opencode.askPermissions`, `opencode.environment`, `bedrock.profile` and `bedrock.region`. In a Remote - SSH window, Agent Tower copies the OpenCode Agent Plus values to the matching `agentTower.chat` settings once per machine. Both sets of settings are in the remote machine's Remote settings. It copies these values from your local user settings only in a local window.

If more than one old extension set a value for a setting the chat pages share, such as the [plan bar](plan-bar.md) (`agentTower.chat.planBar`), Agent Tower uses the first value it finds. It checks Claude Code Plus first, then Codex Plus, then OpenCode Agent Plus. When the extensions had different values, a notice names each such setting, the extension whose value Agent Tower took and the values the others had. You don't need to do anything.

A workspace's settings can hold values of the old extensions too, in the folder's `.vscode/settings.json` or the `.code-workspace` file. The first time Agent Tower starts in that workspace, it writes the matching Agent Tower settings into the same file, unless the workspace already sets them, and leaves the old settings there. Before it writes, it copies the file to `~/.agent-tower-migration/workspace-settings-<time>/`. A notice names the file and the copy. Settings that only your user settings can hold, and values set for one folder of a multi-root workspace, are not copied.

The sections below list each extension's old settings, what each became, and the ones that are not carried over.

## Claude Code Plus

Claude Code Plus changed files inside the Claude Code extension to add features to its panel. Agent Tower leaves those files alone and gives you the features on its own chat page for Claude Code conversations.

### Settings from Claude Code Plus

On first startup, Agent Tower copies the settings you changed in Claude Code Plus, skipping any whose counterparts you've already set in Agent Tower. These settings have names starting with `claudeCodePlus.*`, or `claudeCodeWorkPlan.*` and `claudeCodeExtras.*` in older versions. If you later restore a setting's previous value, Agent Tower leaves it alone. Your settings in Claude Code Plus stay as they are.

| Claude Code Plus (`claudeCodePlus.*`) | Agent Tower |
| --- | --- |
| `show.timestamps` | `agentTower.chat.timestamps` |
| `show.replyDuration` | `agentTower.chat.replyDuration` |
| `show.contextShare` | `agentTower.chat.contextShare` |
| `show.cost` | `agentTower.chat.cost` |
| `show.modelName` | `agentTower.chat.modelName` |
| `show.subAgentTags` | `agentTower.chat.subAgentTags` |
| `show.toc` | `agentTower.chat.conversationNavigation` |
| `show.chime` | `agentTower.chat.chime` |
| `show.footerInfo` | `agentTower.chat.infoButton` |
| `show.footerPlainView` | `agentTower.chat.focusViewButton` |
| `show.footerViewFilter` | `agentTower.chat.viewFilter` |
| `show.footerMute` | `agentTower.chat.chimeButton` |
| `show.replyImages` | `agentTower.chat.replyImages` |
| `show.conversationLinks` | `agentTower.chat.conversationLinks` |
| `show.planBar` | `agentTower.chat.planBar` |
| `userMessageColor` | `agentTower.chat.userMessageColor` |
| `userMessageEdge` | `agentTower.chat.userMessageEdge` |
| `foldedMessageLines` | `agentTower.chat.foldedMessageLines` |
| `supervisorBadgeLanguage` | `agentTower.chat.supervisorBadgeLanguage` |
| `reopenDroppedTabs` | `agentTower.chat.reopenDroppedTabs` |
| `sessionPinsMarginDays` | `agentTower.sessions.claudeCleanupMarginDays` |
| `workPlan` | `agentTower.chat.workPlan` |
| `conversationBrief` | `agentTower.chat.conversationBrief` |
| `workPlanOfferMinTurns` | `agentTower.chat.workPlanOfferMinTurns` |
| `workPlanOfferMinToolCalls` | `agentTower.chat.workPlanOfferMinToolCalls` |
| `workPlanQuietWhenReplyMatches` | `agentTower.chat.workPlanQuietWhenReplyMatches` |
| `tellClaudeYourTimeZone` | `agentTower.chat.tellClaudeYourTimeZone` |
| `detachedEndNotices` | `agentTower.chat.claude.detachedEndNotices` |

Agent Tower skips `show.contextMeter` and `hideBackgroundSessions` because those names mean different things in the two extensions. There is no Agent Tower setting for `hideOfficialSessionList` or `loadRestoredTabs`; after a restart, Agent Tower builds a background tab's page when you first click that tab.

### Where Claude Code Plus's features are

| In Claude Code Plus | In Agent Tower |
| --- | --- |
| Work plan, plan bar | [Work plan](work-plan.md), [Plan bar](plan-bar.md) |
| Timestamps, reply figures | `agentTower.chat.timestamps`, `agentTower.chat.turnFigures` and the settings beside them in [Chat pages](chat.md) |
| Your time zone for Claude | `agentTower.chat.tellClaudeYourTimeZone` ([Token costs](token-costs.md)) |
| Images in replies | [Chat pages](chat.md) |
| Links to other conversations | `agentTower.chat.conversationLinks` |
| Sub-agent tags and filters | `agentTower.chat.subAgentTags`, `agentTower.chat.viewFilter` |
| Conversation navigation | `agentTower.chat.conversationNavigation` |
| Focus view button | [Focus view](claude.md#focus-view) |
| Context meter and its breakdown | The context ring and the [Context usage](claude.md#context-usage) dialog |
| Chimes | `agentTower.chat.chime`, `agentTower.chat.chimeButton` |
| Session information | The information button, whose box also names the transcript's folder under `~/.claude/projects` |
| Token mode | [Token costs](token-costs.md) |
| Agent Plus's session list, which Claude Code Plus used | The [Conversations sidebar](conversations.md) |
| Kept from Claude Code's cleanup | `agentTower.sessions.claudeCleanupMarginDays` ([Archive and delete conversations](archive-and-delete.md#claude-codes-own-cleanup-of-old-conversations)) |
| Status dots on tabs, notices of waits, the unread bell | [The chat tab's icon](chat.md#a-chat-tabs-icon), and [Notifications and the status bar](notifications.md) |
| Tabs back after a restart | `agentTower.chat.reopenDroppedTabs` |
| Agent map, detached commands, background sessions, scheduled prompts, workers | [Background work](claude.md#background-work) |
| Steward | [Supervisor panel](supervisor.md) |

## Codex Plus

On its first start, Agent Tower backs up every file it is about to change to `~/.agent-tower-migration/<time>/`. It then copies Codex's work plans from each `CODEX_HOME` into Agent Tower's plugin data folder in that same `CODEX_HOME`. This includes the `agent-work-plan-plans-<time>` folder that Codex Plus leaves when you uninstall it.

### What is different from Codex Plus

You'll find the Codex Plus session list in the Conversations sidebar, where you see conversations from all agents in one list.

To start a Codex conversation in the **Agent Tower Chat** view, select Codex on the **New** bar at the top of the **Conversations** sidebar and click **New in sidebar**. You can also press Ctrl+N (Cmd+N on macOS) in the message box of a Codex conversation in an Agent Tower chat tab. The shortcut runs Agent Tower's **New Chat in ChatGPT Sidebar** command. OpenAI's Codex extension uses the same title, while Codex Plus called it **New Codex Conversation in the Sidebar**.

Agent Tower draws the chat page itself and leaves the Codex extension's files unchanged, so it has no Codex Plus patch commands. It also has no **Check for Codex Updates** command and does not measure how long a Codex page takes to open.

### Settings from Codex Plus

Agent Tower copies the Codex Plus settings you changed into your Agent Tower settings. It reads and writes only your VS Code user settings. For each setting, it uses `codexPlus.*` if set, or the older `codexExtras.*` otherwise. It copies each setting once and does not sync later changes.

| Codex Plus | Agent Tower |
| --- | --- |
| `codexPlus.contextWindow` | `agentTower.chat.codex.contextWindow` |
| `codexPlus.skillsListBudget` | `agentTower.chat.codex.skillsListBudget` |
| `codexPlus.disabledSkills` | `agentTower.chat.codex.disabledSkills` |
| `codexPlus.wakeUps` | `agentTower.chat.codex.wakeUps` |
| `codexPlus.detachedEndNotices` | `agentTower.chat.codex.detachedEndNotices` |
| `codexPlus.tellCodexYourTimeZone` | `agentTower.chat.tellCodexYourTimeZone` |
| `codexPlus.deleteArchivedAfterDays` | `agentTower.sessions.deleteArchived` or `agentTower.sessions.deleteAfterDays`, as described below |
| `codexPlus.workPlan`, `conversationBrief`, `workPlanOfferMinTurns`, `workPlanOfferMinToolCalls`, `workPlanQuietWhenReplyMatches`, `reopenDroppedTabs`, `replyImages`, `timestamps`, `replyDuration`, `turnFigures`, `conversationNavigation`, `userMessageColor`, `userMessageEdge`, `foldedMessageLines`, `supervisorBadgeLanguage`, `lowContextOutline`, `conversationLinks`, `planBar`, `chime`, `chimeButton`, `infoButton` | The setting of the same name under `agentTower.chat`, such as `agentTower.chat.timestamps` |

Values are copied only into Agent Tower settings you have not set, and only when they fit the setting's type and range. If you later reset the Agent Tower setting to its default, Agent Tower does not copy the Codex Plus value again. Your Codex Plus settings stay as they are. When more than one Plus extension sets the same page setting, Agent Tower uses the first value it finds in this order: Claude Code Plus, Codex Plus, OpenCode Agent Plus.

A `codexPlus.deleteArchivedAfterDays` value of `0` turns off `agentTower.sessions.deleteArchived`. A value above `90` sets `agentTower.sessions.deleteAfterDays` to the number of days, capped at `3650`. Agent Tower skips values from `1` to `90` because its two settings govern archived conversations for every agent. See [Archive and delete conversations](archive-and-delete.md#what-the-list-archives-and-deletes-on-its-own).

After copying `skillsListBudget` and `disabledSkills`, Agent Tower writes their values to the same entries in `config.toml` that Codex Plus used. Agent Tower now manages those entries: if you reset either setting to its default in Agent Tower, it removes that setting's entry from `config.toml`. See [Skills, plugins and AGENTS.md](codex.md#skills-plugins-and-agentsmd).

Agent Tower copies [`contextWindow`](codex.md#context-window) without writing it to `config.toml`. If Codex Plus wrote `model_context_window` there, the entry stays and the context ring shows it as a source of the window's size.

Agent Tower skips `codexPlus.enabled`, `loadRestoredTabs` and `manageCodexUpdates` because they have no corresponding Agent Tower setting. It also skips `contextMeter`, which showed Codex's own meter when you turned the setting off. Agent Tower does not copy the older settings `sessionList`, `sessionsInWorkspaceOnly`, `hideBackgroundSessions`, `recentClosedSessions`, `openButtonTarget`, `newConversationGroup`, `waitingInStatusBar`, `sendAnswers`, `patchCodex`, `installWorkPlanPlugin` and `codexHome`.

## OpenCode Agent Plus

In Agent Tower, OpenCode and Claude Code conversations share a chat page. The controls and rows are laid out as in Claude Code's own panel, so some have moved from where OpenCode Agent Plus put them.

| In OpenCode Agent Plus | In Agent Tower |
| --- | --- |
| The selection chip under the message box shows the file and lines, such as `extension.js:12-20` | It shows `N lines selected`; hover over it for the file and lines |
| A sent message lists its attachments as `Image`, `Selection <file>:<lines>` or a file name | Each attachment is a card: an image with its thumbnail, a selection with the file's name and its lines beside it (`extension.js` `12-20`), a file you can click to open |
| The effort is a drop-down of its own beside the model | The model pill shows the model and, in grey after it, the effort. Click it for the model list, whose bottom row sets the effort: click a level, or `Effort (<level>)` for the next one |
| The model list is as wide as the message box | The list is titled `Model` and lines up with the model pill; its filter works the same |
| The mode is a drop-down | The mode pill opens a menu titled `Mode`, with each mode's description and the current one checked. Shift+Tab in the message box moves to the next mode |
| A permission request names the file to edit | An edit request shows the whole change in the card. A path shows as the file's name with its folder in grey, without the conversation's folder |
| Each answered permission request leaves a line such as `Allowed once` | Answered requests leave no line: the tool's row shows what ran. A denied request keeps its line only when its call has no row of its own |
| An answered question shows the whole form | When two or more choices were left unpicked, it shows only what you chose, with **Show all options** and **Show only the answer** to switch |
| Hover over your message for **Rewind to here** and **Fork from here** | Hover over it for one **Fork or rewind** button: its menu has **Fork session from here**, and **Rewind to here** and **Rewind session to here** while no turn runs ([Fork and rewind](opencode.md#fork-and-rewind)). While the conversation is idle, each reply also has **Fork from here**, which forks everything up to that reply |
| A rewind asks for confirmation in a VS Code dialog | It asks at the top of the chat page and quotes the message; a VS Code dialog asks only when the page cannot |
| Clicking a subagent's card in the Agent map scrolls to the call that started it | Clicking a subagent's or a background command's card opens its details in the [Agent map](chat.md#agent-map). A subagent's card shows its latest step (`Working` before its first), how long it has run and its tokens, updated every second; the conversation's own card reads `Main agent · <model> · <tokens> tokens in context` |
| The copy of your current message pinned at the top folds to `agentTower.chat.foldedMessageLines` | It shows two lines; **Show more of the message** unfolds it to that height |
| A dot marks each line of a reply, with a line from the first dot to the last | Reply text has no dot, except in a Claude Code conversation a short one-line remark the model makes just before a tool call, which has a grey dot, as in the Claude Code panel; a line joins only the tool calls, requests and remarks that follow one another, and runs on past a notice or a subagent's report between two of them |
| A date line sits above the first message of each day | There is none above the conversation's first message, only where the day changes |
| A finished edit row is folded, and unfolds into red and green lines in one column | It starts unfolded, and a change that deletes lines shows the two versions side by side |
| A compaction shows `Compacting the conversation…` | It shows `Compacting conversation` |
| A `Summary` row under the compaction line shows the summary | Click the compaction line itself |

### Your OpenCode Agent Plus settings

Agent Tower copies each `opencodeAgentPlus.*` setting you changed to the setting with the same name under `agentTower.chat`, with two exceptions. For example, `opencodeAgentPlus.bedrock.profile` becomes `agentTower.chat.bedrock.profile`. Each setting is copied once, and only if you haven't set the Agent Tower setting yourself. If Claude Code Plus or Codex Plus also set a chat setting, [their value takes precedence](#your-settings).

| Setting | In Agent Tower |
| --- | --- |
| `opencodeAgentPlus.loadRestoredTabs` | Not copied: Agent Tower has no such setting |
| `opencodeAgentPlus.model` | Copied as the model new OpenCode conversations start with (the one used last), not to `agentTower.chat.openCodeNewConversationModel`. Copied only if it names an OpenCode model, not a `claude/...` or `codex/...` one, and you haven't chosen an OpenCode model in Agent Tower |

The copied model doesn't change which agent **New Conversation** starts.

### A copy downloaded with OpenCode Agent Plus

In the OpenCode Agent Plus folder, Agent Tower looks only for version 2.4.1. It uses that version without asking you to download it again.

After you uninstall the old extensions, Agent Tower makes [one last copy of their data](#after-the-old-extensions-are-gone) the next time it starts. It copies each version folder from the OpenCode Agent Plus `opencode/` folder to `~/.agent-tower-chat/opencode/` unless Agent Tower already has that version. Agent Tower then runs the copy in its own folder.

### OpenCode next to OpenCode Agent Plus

Agent Tower waits until no OpenCode conversation is running a turn before it restarts OpenCode ([Restarting OpenCode](opencode.md#restarting-opencode)). OpenCode Agent Plus restarts OpenCode at once, so a running turn ends with an error.

When `agentTower.chat.opencode.path` is empty, Agent Tower skips copies older than 1.19.6 on `PATH` or in an installer's folder and keeps looking, including for the copy installed by **Download OpenCode 2.4.1**. It uses an old copy only if it finds nothing else. OpenCode Agent Plus uses the first copy it finds and reports when it is too old, so an old copy on `PATH` can block the conversation list and keep you from starting conversations even if you have a working copy installed. When you set `agentTower.chat.opencode.path`, both extensions use that copy even if it is too old.

## What the old conversation lists bring over

Agent Plus and Agent Tower share the same conversation list record on this machine, so your Agent Plus pins, groups, title colours and archived state are already in the list. The first time Agent Tower lists a project's conversations, it also copies the pins and title colours that Claude Code Plus kept, and the title colours of earlier Codex Plus releases. The import keeps any change you've made to those settings or to title colours in the list. See [What comes over from other conversation lists](organize-conversations.md#what-comes-over-from-other-conversation-lists).

Earlier Codex Plus releases had their own session list and stored your title colours in VS Code's global state under `codexPlus.titleColors`. The Conversations sidebar imports those colours from every VS Code profile. A remote window does not find them because VS Code keeps global state on the computer the window runs on, not on the remote machine where Agent Tower runs.

Later Codex Plus releases passed your title colours to the session list they share with Agent Tower. Those colours come over with the list.

Agent Plus, Claude Code Plus and Codex Plus each kept a list of conversations you recently closed in a workspace. Once per workspace, Agent Tower adds those conversations to [Recently closed](conversations.md#reopen-a-closed-conversation) using the time you closed each one. If you closed a conversation in Agent Tower after that time, it keeps the later closing.

Those lists are in VS Code's workspace state, where VS Code keeps an extension's data for one workspace. In a remote window, VS Code keeps workspace state on your local computer, so Agent Tower on the remote machine cannot find them, and `Recently closed` there starts with only the conversations you close in Agent Tower.

## Coming from the Claude Code and Codex extensions

If you have the Claude Code or Codex extension installed, Agent Tower runs the `claude` or `codex` program that comes with that extension. Otherwise, it looks for the program elsewhere, starting with `PATH`. Agent Tower reads some of the Claude Code extension's settings but none of the Codex extension's. For differences between Agent Tower chat pages and the extensions' panels, see [Claude Code](claude.md) and [Codex](codex.md).

The **Conversations** sidebar lists this workspace's Claude Code and Codex conversations, including those you started in either extension's panel. Select a conversation to continue it in an Agent Tower chat page.

A conversation can be open in only one place at a time. If the agent's own panel, a terminal or another VS Code window has it open, the chat tab says so. Close it there, then select **Try again** (**Retry** for Codex) to [open the conversation in the chat tab](chat.md#open-a-conversation). If a Claude Code chat tab can identify which panel, terminal or window has the conversation, the tab opens it automatically when you close it there.

When a window starts, VS Code may reopen conversations in Claude Code's panel or Codex's page. The first time Agent Tower starts in such a window, it asks `Move this tab to Agent Tower?` for one tab or `Move these tabs to Agent Tower?` for several. The prompt shows how many conversations are open and how many are running a turn. You see this prompt once per workspace, with one exception.

While the extensions Agent Tower replaces (Claude Code Plus, Codex Plus, OpenCode Agent Plus and Agent Plus) are installed, opening conversations from their list opens tabs in Claude Code's panel or Codex's page. Those tabs can be open after Agent Tower has already asked.

If Agent Tower started at least once in the workspace while one of those extensions was installed, it asks one more time at the first window start after you uninstall or disable those extensions. This includes a workspace where Agent Tower 1.1.0 asked while they were installed, if they were on the machine when Agent Tower first started there. After that second question, Agent Tower does not ask again on startup.

Select **Move to Agent Tower** to close those tabs. This stops any turns they are running and opens each conversation in an Agent Tower chat page in the same editor group as its original tab. A Claude Code conversation opens once the Claude Code process of its closed tab has ended, which can take some seconds. If you reload the window before then, for example right after uninstalling an extension, Agent Tower opens the conversations still waiting when the window starts again. **Cancel** leaves the tabs where they are.

If you haven't sent a message in a Claude Code tab, that tab has no conversation Agent Tower can open. **Move to Agent Tower** opens a new Claude Code conversation in that tab's editor group instead.

If Agent Tower cannot tell which conversation a Claude Code tab holds, that tab stays where it is. A notification names the tab and tells you to close it there and open the conversation from Agent Tower's list.

In a trusted workspace, you can run **Agent Tower: Move Conversations from Claude Code's Panel and Codex's Page** from the Command Palette at any time. It asks the same question about the conversation tabs open in Claude Code's panel or Codex's page in this window, whether or not Agent Tower has asked before.

If no such tab is open, the command shows `There is nothing to move: no conversation is open in Claude Code's panel or Codex's page in this window.`

## See also

- [Getting started](getting-started.md)
- [Claude Code](claude.md), [Codex](codex.md) and [OpenCode](opencode.md)
- [Uninstall](uninstall.md)
