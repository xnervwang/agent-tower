# Settings and commands

Every Agent Tower setting and command, with the chapter that explains it. Search for `agentTower` in VS Code's Settings editor and look under **Agent Tower**.

## Settings

| Setting | Default | Set in | Explained in |
| --- | --- | --- | --- |
| `agentTower.tokenMode` | `all` | User | [Token costs](token-costs.md#choose-a-token-mode) |
| `agentTower.skillSearch` | `auto` | User | [Skill search](skill-search.md#settings) |
| `agentTower.workPlanView` | `true` | User or Workspace | [Work plan](work-plan.md#settings) |
| `agentTower.conversationsView` | `true` | User or Workspace | [Conversations panel](conversations-panel.md#settings), [Notifications and the status bar](notifications.md#see-which-conversations-need-you) |
| `agentTower.notifications.enabled` | `true` | User or Workspace | [Notifications and the status bar](notifications.md#turn-notifications-off) |
| `agentTower.notifications.finished` | `true` | User or Workspace | [Notifications and the status bar](notifications.md#turn-notifications-off) |
| `agentTower.notifications.waiting` | `true` | User or Workspace | [Notifications and the status bar](notifications.md#turn-notifications-off) |
| `agentTower.systemNotifications` | `false` | User | [Notifications and the status bar](notifications.md#notifications-outside-vs-code) |
| `agentTower.webviewRequestLimit` | `ask` | User | [VS Code's request limit](request-limit.md#when-agent-tower-asks) |
| `agentTower.sessions.archiveAfterDays` | `14` | User or Workspace | [Archive and delete conversations](archive-and-delete.md#what-the-list-archives-and-deletes-on-its-own) |
| `agentTower.sessions.deleteArchived` | `true` | User or Workspace | [Archive and delete conversations](archive-and-delete.md#what-the-list-archives-and-deletes-on-its-own) |
| `agentTower.sessions.deleteAfterDays` | `90` | User or Workspace | [Archive and delete conversations](archive-and-delete.md#what-the-list-archives-and-deletes-on-its-own) |
| `agentTower.sessions.claudeCleanupMarginDays` | `14` | User or Workspace | [Archive and delete conversations](archive-and-delete.md#claude-codes-own-cleanup-of-old-conversations) |
| `agentTower.sessions.recentlyClosed` | `10` | User or Workspace | [Conversations sidebar](conversations.md#reopen-a-closed-conversation) |
| `agentTower.sessions.hideBackground` | `true` | User or Workspace | [Organize conversations](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations) |
| `agentTower.sessions.newConversationAgents` | `{"claude": true, "codex": true, "antigravity": true, "opencode": true}` | User or Workspace | [Conversations sidebar](conversations.md#choose-which-agents-are-offered) |
| `agentTower.temporaryConversations.deleteAfterMinutes` | `10` | User or Workspace | [Temporary conversations](temporary-conversations.md#after-you-close-it) |
| `agentTower.messages.maxPerTenMinutes` | `30` | User or Workspace | [Messages between conversations](messages.md#limit-messages-between-two-conversations) |
| `agentTower.supervisors.noticeBatchMinutes` | `10` | User | [Supervisor panel](supervisor.md#see-when-a-conversation-needs-attention) |
| `agentTower.chat.claudeNewConversationModel` | empty | User or Workspace | [Chat pages](chat.md#model-and-effort-of-new-conversations) |
| `agentTower.chat.claudeNewConversationEffort` | empty | User or Workspace | [Chat pages](chat.md#model-and-effort-of-new-conversations) |
| `agentTower.chat.codexNewConversationModel` | empty | User or Workspace | [Chat pages](chat.md#model-and-effort-of-new-conversations) |
| `agentTower.chat.codexNewConversationEffort` | empty | User or Workspace | [Chat pages](chat.md#model-and-effort-of-new-conversations) |
| `agentTower.chat.antigravityNewConversationModel` | empty | User or Workspace | [Chat pages](chat.md#model-and-effort-of-new-conversations) |
| `agentTower.chat.antigravityNewConversationEffort` | empty | User or Workspace | [Chat pages](chat.md#model-and-effort-of-new-conversations) |
| `agentTower.chat.openCodeNewConversationModel` | empty | User or Workspace | [Chat pages](chat.md#model-and-effort-of-new-conversations) |
| `agentTower.chat.openCodeNewConversationEffort` | empty | User or Workspace | [Chat pages](chat.md#model-and-effort-of-new-conversations) |
| `agentTower.chat.openCodeModels` | `auto` | User | [OpenCode](opencode.md#settings) |
| `agentTower.chat.autosave` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.attachOpenFile` | `true` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.attachSelection` | `true` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.useCtrlEnterToSend` | `false` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.ctrlJInsertsNewline` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.codex.composerEnterBehavior` | `enter` | User or Workspace | [Codex](codex.md#settings) |
| `agentTower.chat.contextUsageThreshold` | `0` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.escapeStops` | `true` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.hideOnboarding` | `false` | User or Workspace | [Claude Code](claude.md#before-your-first-message) |
| `agentTower.chat.dailyTip` | `true` | User or Workspace | [Chat pages](chat.md#the-days-tip) |
| `agentTower.chat.respectGitIgnore` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.replyStreaming` | `paragraphs` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.showFixActions` | `true` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.opencode.path` | empty | User or Remote | [OpenCode](opencode.md#settings) |
| `agentTower.chat.opencode.askPermissions` | `false` | User or Remote | [OpenCode](opencode.md#settings) |
| `agentTower.chat.opencode.environment` | `{}` | User or Remote | [OpenCode](opencode.md#settings) |
| `agentTower.chat.opencode.wakeUps` | `true` | User | [OpenCode](opencode.md#wake-ups), [Token costs](token-costs.md#what-each-feature-adds) |
| `agentTower.chat.opencode.detachedEndNotices` | `true` | User | [OpenCode](opencode.md#when-a-detached-command-ends), [Token costs](token-costs.md#what-each-feature-adds) |
| `agentTower.chat.todoList` | `true` | User | [OpenCode](opencode.md#settings) |
| `agentTower.chat.bedrock.profile` | empty | User or Remote | [OpenCode](opencode.md#settings) |
| `agentTower.chat.bedrock.region` | empty | User or Remote | [OpenCode](opencode.md#settings) |
| `agentTower.chat.engine` | `auto` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.claude.channels` | `[{"name": "Claude Code"}]` | User or Remote | [Claude Code](claude.md#choose-how-claude-starts) |
| `agentTower.chat.claude.usePythonEnvironment` | `true` | User or Workspace | [Claude Code](claude.md#environment-and-lifetime) |
| `agentTower.chat.codex.channels` | `[{"name": "Codex"}]` | User or Remote | [Codex](codex.md#channels) |
| `agentTower.chat.codex.contextWindow` | `{}` | User | [Codex](codex.md#context-window) |
| `agentTower.chat.codex.skillsListBudget` | `0` | User | [Codex](codex.md#skills-plugins-and-agentsmd) |
| `agentTower.chat.codex.disabledSkills` | `[]` | User | [Codex](codex.md#skills-plugins-and-agentsmd) |
| `agentTower.chat.codex.contextMeter` | `false` | User or Workspace | [Codex](codex.md#codex-settings) |
| `agentTower.chat.codex.followUpQueueMode` | `queue` | User or Workspace | [Codex](codex.md#settings) |
| `agentTower.chat.codex.conversationDetailMode` | `STEPS_COMMANDS` | User | [Codex](codex.md#how-much-of-each-turn-the-log-shows) |
| `agentTower.chat.codex.reviewDelivery` | `inline` | User or Workspace | [Codex](codex.md#code-review) |
| `agentTower.chat.codex.wakeUps` | `true` | User | [Codex](codex.md#wake-ups), [Token costs](token-costs.md#what-each-feature-adds) |
| `agentTower.chat.codex.detachedEndNotices` | `true` | User | [Token costs](token-costs.md#what-each-feature-adds), [Codex](codex.md#settings) |
| `agentTower.chat.antigravity.channels` | `[{"name": "Antigravity"}]` | User or Remote | [Antigravity](antigravity-setup.md#choose-how-agy-starts) |
| `agentTower.chat.claude.detachedEndNotices` | `true` | User | [Claude Code](claude.md#when-the-work-ends), [Token costs](token-costs.md#what-each-feature-adds) |
| `agentTower.chat.claude.initialPermissionMode` | empty (last used) | User or Remote | [Claude Code](claude.md#permission-modes) |
| `agentTower.chat.claude.processWrapper` | empty | User or Remote | [Claude Code](claude.md#choose-how-claude-starts) |
| `agentTower.chat.claude.disableLoginPrompt` | `false` | User or Workspace | [Claude Code](claude.md#sign-in) |
| `agentTower.chat.workPlan` | `true` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.workPlanOfferMinTurns` | `3` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.workPlanOfferMinToolCalls` | `25` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.workPlanQuietWhenReplyMatches` | empty | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.planBar` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.conversationLinks` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.replyImages` | `true` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.supervisorBadgeLanguage` | `auto` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.foldedMessageLines` | `8` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.focusView` | `false` | User | [Chat pages](chat.md#settings), [Claude Code](claude.md#focus-view) |
| `agentTower.chat.preferredLocation` | `panel` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.tabBarButton` | `tab` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.openOnStartup` | `false` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.userMessageColor` | empty | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.timestamps` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.turnFigures` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.replyDuration` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.conversationNavigation` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.userMessageEdge` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.infoButton` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.lowContextOutline` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.contextMeter` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.contextShare` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.cost` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.modelName` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.subAgentTags` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.focusViewButton` | `true` | User or Workspace | [Chat pages](chat.md#settings), [Claude Code](claude.md#focus-view) |
| `agentTower.chat.viewFilter` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.detachedCommands` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.backgroundSessions` | `true` | User or Workspace | [Claude Code](claude.md#work-left-running) |
| `agentTower.chat.lockEditorGroups` | `true` | User or Workspace | [Chat pages](chat.md#open-a-conversation) |
| `agentTower.chat.openSessionsInActiveGroup` | `false` | User or Workspace | [Chat pages](chat.md#open-a-conversation) |
| `agentTower.chat.scrollToBottomOnSend` | `true` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.typingDelay` | `true` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.typingDelayLogAbove` | `50` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.spinnerVerbs` | `{"mode": "append", "verbs": []}` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.chime` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.chimeButton` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.reopenDroppedTabs` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.enableNewConversationShortcut` | `false` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.promptSuggestions` | `true` | User or Workspace | [Claude Code](claude.md#side-questions-and-suggestions) |
| `agentTower.chat.reopenClosedSessionShortcut` | `true` | User or Workspace | [Chat pages](chat.md#settings) |
| `agentTower.chat.commentCodeLens` | `codex` | User or Workspace | [Chat pages](chat.md#start-a-conversation) |
| `agentTower.chat.runInBackground` | `true` | User or Workspace | [Conversations in the background](background.md#settings) |
| `agentTower.chat.resumeInterruptedTurns` | `true` | User | [Conversations in the background](background.md#resume-stopped-turns) |
| `agentTower.chat.scheduledTasks` | `true` | User | [Scheduled tasks](scheduled-tasks.md#where-scheduled-tasks-appear) |
| `agentTower.chat.scheduledTasksRemoveOneTimeAfterDays` | `3` | User | [Manage scheduled tasks](scheduled-tasks-manage.md#automatic-deletion-of-one-time-tasks) |
| `agentTower.chat.scheduledNewConversations` | `true` | User | [Scheduled tasks](scheduled-tasks-new-conversations.md) |
| `agentTower.chat.scheduledCommands` | `true` | User | [Tasks that run a command](scheduled-tasks-commands.md) |
| `agentTower.chat.pinPrompt` | `true` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.transcriptWidth` | `wide` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.conversationBrief` | `true` | User | [Chat pages](chat.md#settings) |
| `agentTower.chat.resources` | `true` | User | [Resources](resources.md#settings), [Token costs](token-costs.md#what-each-feature-adds) |
| `agentTower.chat.scheduleTools` | `true` | User | [Scheduled tasks](scheduled-tasks-models.md), [Token costs](token-costs.md#what-each-feature-adds) |
| `agentTower.chat.tellClaudeYourTimeZone` | `true` | User | [Token costs](token-costs.md#what-each-feature-adds), [Claude Code](claude.md#settings) |
| `agentTower.chat.tellCodexYourTimeZone` | `true` | User | [Token costs](token-costs.md#what-each-feature-adds), [Codex](codex.md#settings) |
| `agentTower.chat.tellAntigravityYourTimeZone` | `true` | User | [Token costs](token-costs.md#what-each-feature-adds), [Antigravity](antigravity.md#settings) |
| `agentTower.chat.tellOpenCodeYourTimeZone` | `true` | User | [OpenCode](opencode.md#settings) |

| Set in | Where you can set it |
| --- | --- |
| `User` | Your user settings only |
| `User or Remote` | Your user settings, or the remote machine's settings in a Remote-SSH window |
| `User or Workspace` | Your user settings, or a workspace's settings |

## Commands

| Command | In the Command Palette | Where else | Explained in |
| --- | --- | --- | --- |
| **Agent Tower: Refresh** | no | The Work plan view's title bar | [Work plan](work-plan.md#open-the-plan-file) |
| **Agent Tower: Open the Work Plan File** | no | The Work plan view's title bar, a row's right-click menu | [Work plan](work-plan.md#open-the-plan-file) |
| **Agent Tower: Show Conversations** | yes | The Work plan view's title bar, a click on the **Conversations** status bar entry while `agentTower.conversationsView` is on | [Conversations panel](conversations-panel.md#the-conversations-view) |
| **Agent Tower: Show Status** | yes |  | [Getting started](getting-started.md#check-that-it-works) |
| **Agent Tower: Settings** | yes |  | [Settings and commands](settings.md#settings) |
| **Agent Tower: Put Back VS Code's Request Limit** | yes |  | [VS Code's request limit](request-limit.md#put-the-limit-back) |
| **Agent Tower: Choose the Token Mode** | no | A click on the token mode entry in the status bar | [Token costs](token-costs.md#choose-a-token-mode) |
| **Agent Tower: Show a Row of the Work Plan** | no | A click on a row of the Work plan view | [Work plan](work-plan.md#look-at-a-row) |
| **Agent Tower: Remove Now** | no | The trash button on an item of the Resources view | [Resources](resources.md#remove-or-unregister-an-item) |
| **Agent Tower: Unregister** | no | The X button on an item of the Resources view | [Resources](resources.md#remove-or-unregister-an-item) |
| **New Skill** | yes | The Agent Files view's title bar; the plus-folder button on a skills folder's row and its right-click menu | [Agent files](agent-files.md#make-a-skill-or-a-rule) |
| **New Rule** | yes | The Agent Files view's title bar; the plus-file button on a rules folder's row and its right-click menu | [Agent files](agent-files.md#make-a-skill-or-a-rule) |
| **Refresh** | no | The Agent Files view's title bar | [Agent files](agent-files.md#when-the-view-reads-the-files) |
| **Open** | no | A click on a skill or file in the Agent Files view | [Agent files](agent-files.md#open-a-skill-or-a-file) |
| **Rename...** | no | The right-click menu of a skill or file in the Agent Files view | [Agent files](agent-files.md#rename-or-delete) |
| **Delete** | no | The right-click menu of a skill or file in the Agent Files view | [Agent files](agent-files.md#rename-or-delete) |
| **Reveal in Folder** | no | The right-click menu of a row in the Agent Files view, except in a remote window other than WSL | [Agent files](agent-files.md#copy-a-path-or-reveal-it) |
| **Copy Path** | no | The right-click menu of a row in the Agent Files view | [Agent files](agent-files.md#copy-a-path-or-reveal-it) |
| **Agent Tower: Answer a Question** | no | A click on a question in the Conversations view | [Conversations panel](conversations-panel.md#answer-a-question) |
| **Agent Tower: Go to a Conversation** | no | A click on a doing row in the Conversations view, a waiting row's link, a plan bar's supervisor label | [Work plan](work-plan.md#rows-that-wait-for-something) |
| **Agent Tower: Show Where a Conversation Stands** | no | A click on a conversation in the Conversations view | [Conversations panel](conversations-panel.md#see-where-a-conversation-stands) |
| **Agent Tower: Go to the Conversation** | no | The arrow at the end of a conversation's row in the Conversations view | [Conversations panel](conversations-panel.md#the-conversations-view) |
| **Agent Tower: Show the Conversations That Need You** | no | A click on the **Conversations** status bar entry while `agentTower.conversationsView` is off | [Notifications and the status bar](notifications.md#see-which-conversations-need-you) |
| **Agent Tower: Open a Conversation That Needs You** | no | **Open** on a notification | [Notifications and the status bar](notifications.md#open-the-conversation-from-a-notification) |
| **Agent Tower: Show a Conversation's Work Plan** | no | A click on a plan bar | [Plan bar](plan-bar.md#read-the-bar) |
| **Agent Tower: Answer a Question in a Conversation's Plan** | no | `to decide` on a plan bar, a question row in the Work plan view | [Plan bar](plan-bar.md#read-the-bar) |
| **Agent Tower: Write About This Row in Its Conversation** | no | The pen at the end of a row in the Work plan view | [Work plan](work-plan.md#write-about-a-row-in-its-conversation) |
| **Agent Tower: Archive Closed Rows** | no | The Work plan view's title bar; **Archive closed rows** in the Supervisor panel's heading | [Work plan](work-plan.md#archive-closed-rows) |
| **Agent Tower: Search Conversations** | no | The Conversations sidebar's title bar | [Conversations sidebar](conversations.md#narrow-the-list) |
| **Agent Tower: Choose the Agents Shown** | no | The Conversations sidebar's title bar | [Conversations sidebar](conversations.md#narrow-the-list) |
| **New Session** | no | The plus button in the Conversations sidebar's title bar | [Conversations sidebar](conversations.md#start-a-conversation) |
| **New Group** | no | The folder button in the Conversations sidebar's title bar | [Organize conversations](organize-conversations.md#group-conversations) |
| **Agent Tower: Reopen Closed Conversation** | yes | The Conversations sidebar's `...` menu; Ctrl+Shift+T (Cmd+Shift+T on macOS) when the last thing closed in the window was a conversation | [Conversations sidebar](conversations.md#reopen-a-closed-conversation) |
| **Agent Tower: Find Conversation by Title or ID...** | no | The Conversations sidebar's `...` menu | [Conversations sidebar](conversations.md#jump-to-a-conversation-by-title-or-id) |
| **Agent Tower: Show Conversation Dependencies** | no | The Conversations sidebar's title bar; every editor's title bar, after the Agent Tower button | [Conversations sidebar](conversations.md#see-who-waits-on-whom) |
| **Agent Tower: Show Global Conversations** | yes | The Conversations sidebar's title bar; every editor's title bar, after the dependency graph's button | [Conversations sidebar](conversations.md#see-every-conversation-on-this-machine) |
| **Agent Tower: Next Conversation** | yes |  | [Conversations sidebar](conversations.md#jump-to-a-conversation-by-title-or-id) |
| **Agent Tower: Previous Conversation** | yes |  | [Conversations sidebar](conversations.md#jump-to-a-conversation-by-title-or-id) |
| **Agent Tower: New Temporary Conversation** | yes |  | [Temporary conversations](temporary-conversations.md#start-a-temporary-conversation) |
| **Agent Tower: New Scheduled Task** | no | **New Task** at the top of the Scheduled tasks view | [Scheduled tasks](scheduled-tasks.md#make-a-task) |
| **Agent Tower: Show Scheduled Tasks** | no | The **Scheduled tasks** tab in the bottom panel; **Show Scheduled Tasks** in the notice that sums up runs | [Scheduled tasks](scheduled-tasks-manage.md#use-the-scheduled-tasks-view) |
| **Agent Tower: Pause All Scheduled Tasks** | no | **Pause All** at the top of the Scheduled tasks view | [Scheduled tasks](scheduled-tasks-manage.md#run-pause-edit-and-delete) |
| **New Conversation** | yes, in a trusted workspace |  | [Chat pages](chat.md#commands) |
| **Open Walkthrough** | no | VS Code's Welcome page, under Walkthroughs | [Getting started](getting-started.md#start-your-first-conversation) |
| **Agent Tower: Open** | no | The button with Agent Tower's logo, three panels joined by lines, in an editor's title bar | [Chat pages](chat.md#commands) |
| **Agent Tower: Open Temporary Conversation** | yes, in a trusted workspace | The hourglass button right after the Agent Tower button in an editor's title bar | [Temporary conversations](temporary-conversations.md#from-the-editor-title-bar) |
| **New Conversation with the Agent Shown** | no | Ctrl+N (Cmd+N on macOS) in a chat tab or the Agent Tower Chat view, but for Codex's, while `agentTower.chat.enableNewConversationShortcut` is on; Cmd+Shift+Esc on macOS, Ctrl+Shift+Esc on Linux, Shift+Alt+Y on Windows, anywhere, the terminal included, opening a [chat tab](chat.md) | [Chat pages](chat.md#commands) |
| **New Claude Code Conversation** | no | The **New** bar in the Conversations sidebar with Claude Code chosen; `/new` in a Claude Code conversation | [Claude Code](claude.md#start-a-claude-code-conversation) |
| **New Codex Conversation in a Tab** | no | The button with Codex's logo in an editor's title bar, once Codex's program has been found | [Codex](codex.md#start-a-codex-conversation) |
| **New Chat in ChatGPT Sidebar** | no | Ctrl+N (Cmd+N on macOS) in the message box of a Codex chat tab | [Codex](codex.md#start-a-codex-conversation) |
| **New Antigravity Conversation** | no | The **New** bar in the Conversations sidebar with Antigravity chosen; `/new` in an Antigravity conversation | [Chat pages](chat.md#commands) |
| **New OpenCode Conversation** | no | The **New** bar in the Conversations sidebar with OpenCode chosen; `/new` in an OpenCode conversation | [Chat pages](chat.md#commands) |
| **Open Codex** | no |  | [Codex](codex.md#start-a-codex-conversation) |
| **Open Codex Sidebar** | no | The button with Codex's logo in an editor's title bar, with `agentTower.chat.tabBarButton` set to `sidebar`, runs it as **Agent Tower: Open Codex Sidebar** | [Codex](codex.md#start-a-codex-conversation) |
| **Agent Tower: Open Codex Sidebar** | no | The button with Codex's logo in an editor's title bar, once Codex's program has been found, with `agentTower.chat.tabBarButton` set to `sidebar`; it does what **Open Codex Sidebar** does | [Codex](codex.md#start-a-codex-conversation) |
| **Add File to Codex Chat** | no | A file tab's right-click menu, while the chat page used last is a Codex conversation's | [Codex](codex.md#commands) |
| **Implement TODO Comment** | no | The link above a TODO comment in a file, named for the agent `agentTower.chat.commentCodeLens` picks (**Implement with Claude Code**, **Implement with Codex** or **Implement with OpenCode**) | [Chat pages](chat.md#start-a-conversation) |
| **Session History** | no | The history button in the title bar of the Agent Tower Chat view | [Chat pages](chat.md#commands) |
| **Hide Session History** | no | The history button in the title bar of the Agent Tower Chat view, while the list is open | [Chat pages](chat.md#commands) |
| **New Conversation in the Sidebar** | yes, in a trusted workspace | The plus button in the title bar of the Agent Tower Chat view | [Chat pages](chat.md#commands) |
| **Open in New Window** | yes, in a trusted workspace |  | [Chat pages](chat.md#commands) |
| **Open in Primary Editor** | yes, in a trusted workspace |  | [Chat pages](chat.md#commands) |
| **Open the Chat Sidebar** | yes, in a trusted workspace | The button with the Work plan view's icon in an editor's title bar, with `agentTower.chat.tabBarButton` set to `sidebar` | [Chat pages](chat.md#commands) |
| **Close the Sidebar's Conversation** | yes, while the sidebar shows a conversation and is narrower than 400 pixels, in a trusted workspace | The close button in the title bar of the Agent Tower Chat view, while the view is at least 400 pixels wide | [Chat pages](chat.md#commands) |
| **Open Conversation** | yes, in a trusted workspace | `Open in Agent Tower Chat` in the menu of a Claude Code or Codex row in the Conversations sidebar | [Chat pages](chat.md#commands) |
| **Rename Conversation** | no | A chat tab's right-click menu; the `...` menu of the editor title; a Codex chat page's right-click menu | [Chat pages](chat.md#commands) |
| **Fork Conversation** | no | A chat tab's right-click menu; the `...` menu of the editor title; the chat page's right-click menu | [Chat pages](chat.md#commands) |
| **Mark as Unread** | no | A chat tab's right-click menu; a Codex chat page's right-click menu | [Chat pages](chat.md#commands) |
| **Add to Group...** | no | A Codex chat page's right-click menu | [Chat pages](chat.md#commands) |
| **Mark Session as Unread** | no | A Claude Code, Antigravity or OpenCode chat page's right-click menu; same as **Mark as Unread** | [Chat pages](chat.md#commands) |
| **Rename Session Tab** | no | A Claude Code or OpenCode chat page's right-click menu; same as **Rename Conversation** | [Chat pages](chat.md#commands) |
| **Add Session Tab to Group** | no | A Claude Code, Antigravity or OpenCode chat page's right-click menu; same as **Add to Group...** | [Chat pages](chat.md#commands) |
| **Copy Link** | no | The chat page's right-click menu on a link | [Chat pages](chat.md#commands) |
| **Undo** | no | The right-click menu of a text box on Agent Tower's pages | [Chat pages](chat.md#commands) |
| **Redo** | no | The right-click menu of a text box on Agent Tower's pages | [Chat pages](chat.md#commands) |
| **Select All** | no | The right-click menu of a text box on Agent Tower's pages | [Chat pages](chat.md#commands) |
| **Open in Integrated Browser** | no | The chat page's right-click menu on a web link | [Chat pages](chat.md#commands) |
| **Reveal in Explorer View** | no | The chat page's right-click menu on a link to a file | [Chat pages](chat.md#commands) |
| **Quote Reply Text** | no | The chat page's right-click menu on words selected in a reply | [Chat pages](chat.md#commands) |
| **Archive Closed Rows** | no | The plan bar's right-click menu on a chat page | [Work plan](work-plan.md#archive-closed-rows) |
| **Ask Side Question About Reply Text** | no | The chat page's right-click menu on words selected in a reply, in a Claude Code conversation | [Claude Code](claude.md#side-questions-and-suggestions) |
| **Archive Conversation** | no | A chat tab's right-click menu; the `...` menu of the editor title; `/archive` on the chat page of a Claude Code, Antigravity or OpenCode conversation | [Chat pages](chat.md#commands) |
| **Set Goal...** | no | `/goal <objective>` in a Codex conversation | [Codex](codex.md#goals) |
| **Pause Goal** | no | A Codex conversation's row in the session list | [Codex](codex.md#goals) |
| **Resume Goal** | no | A Codex conversation's row in the session list | [Codex](codex.md#goals) |
| **Clear Goal** | no | A Codex conversation's row in the session list | [Codex](codex.md#goals) |
| **Install the Work Plan Plugin into Codex** | yes, in a trusted workspace | The row above a Codex conversation's plan, when the plugin is not installed | [Codex](codex.md#the-work-plan-in-codex) |
| **Stop Loading the Work Plan Plugin in Codex** | yes, in a trusted workspace |  | [Codex](codex.md#the-work-plan-in-codex) |
| **Trust the Work Plan Hooks in Codex** | no | The row above a Codex conversation's plan, when its hooks are not trusted | [Codex](codex.md#the-work-plan-in-codex) |
| **Install the Work Plan Plugin into Claude Code** | yes, in a trusted workspace |  | [Claude Code](claude.md#commands) |
| **Stop Loading the Work Plan Plugin in Claude Code** | yes, in a trusted workspace |  | [Claude Code](claude.md#commands) |
| **Choose Model for New Conversations** | yes, in a trusted workspace |  | [Chat pages](chat.md#commands) |
| **Test OpenCode Connection** | yes, in a trusted workspace |  | [OpenCode](opencode.md#commands) |
| **Download OpenCode 2.4.1** | no | **Download OpenCode** in the notice or dialog when Agent Tower can't find OpenCode, and in the OpenCode note of the Conversations sidebar | [OpenCode](opencode.md#commands) |
| **Set Amazon Bedrock API Key** | yes, in a trusted workspace |  | [OpenCode](opencode.md#commands) |
| **Clear Amazon Bedrock API Key** | yes, in a trusted workspace |  | [OpenCode](opencode.md#commands) |
| **Show MCP Servers** | no | `/mcp` in a Codex or Antigravity conversation, and in an OpenCode conversation on OpenCode 1 | [Chat pages](chat.md#commands), [Codex](codex.md#commands), [Antigravity](antigravity.md#commands) |
| **Show Logs** | yes, in a trusted workspace |  | [Chat pages](chat.md#commands) |
| **Show Typing Delay** | yes, in a trusted workspace |  | [Chat pages](chat.md#commands) |
| **Choose How Replies Stream** | no | A click on the reply streaming item at the right end of the status bar | [Chat pages](chat.md#commands) |
| **Stop Background Conversations** | yes, in a trusted workspace |  | [Conversations in the background](background.md#commands) |
| **Restart Background Process** | yes, in a trusted workspace | **Restart Background Process** in the box at the top of the Scheduled tasks view, while the background conversations are stopped or the background process runs an earlier build | [Conversations in the background](background.md#commands) |
| **Move Conversations from Claude Code's Panel and Codex's Page** | yes, in a trusted workspace |  | [Coming from another extension](migrate.md#coming-from-the-claude-code-and-codex-extensions) |
| **Toggle Focus View** | no | Ctrl+Alt+F in a chat tab or the Agent Tower Chat view; the **Focus** button under the message box | [Chat pages](chat.md#commands), [Claude Code](claude.md#focus-view) |
| **Connect a Model Provider** | no | `Connect a provider…` in a chat tab's model list | [OpenCode](opencode.md#commands) |
| **Sign In to an Agent** | yes, in a trusted workspace | **Sign in** in Claude Code's or Codex's part of Account & usage, while it needs a sign-in and has none | [Claude Code](claude.md#sign-in), [Codex](codex.md#sign-in) |
| **Install an Agent…** | yes, in a trusted workspace | The install dialog that opens when an agent is not installed, **Install** under a conversation's error, a tab that can't open its conversation and the note above the **Conversations** list; a link in the descriptions of the settings that name the agents' programs (`program` in each agent's channels, and `agentTower.chat.opencode.path`) | [Install the agents](install-agents.md#let-agent-tower-install-it) |
| **Codex Settings** | no | `/settings` in a Codex conversation | [Codex](codex.md#codex-settings) |
| **Open Codex config.toml** | no | **Open config.toml** in Codex Settings | [Codex](codex.md#codex-settings) |
| **Log Out of Codex** | yes, in a trusted workspace | **Log out** in Codex's part of Account & usage, while Codex is signed in with a ChatGPT account or an API key | [Codex](codex.md#check-the-account-and-log-out) |
| **Log Out of Claude Code** | yes, in a trusted workspace | **Log out** in Claude Code's part of Account & usage, with a claude.ai account or a Console account | [Claude Code](claude.md#sign-in) |
| **Claude Code Account and Usage** | no | **View details** in Claude Code's part of Account & usage; `/usage` in a Claude Code conversation | [Claude Code](claude.md#sign-in) |
| **Open Claude Code in Terminal** | no | **Open Claude in Terminal** in a Claude Code conversation's command menu, and `/terminal` there | [Claude Code](claude.md#claude-codes-dialogs-cards-and-commands) |
| **Open a New opencode Session in Terminal** | no | **Open new opencode session in Terminal** in an OpenCode conversation's command menu, and `/terminal` there | [OpenCode](opencode.md#commands) |
| **Open a New Codex Session in Terminal** | no | **Open new Codex session in Terminal** in a Codex conversation's command menu, and `/terminal` there | [Codex](codex.md#commands) |
| **Cycle Codex Speed** | no | The **Speed** rows of a Codex conversation's model list; `/fast` and the other speeds in a Codex conversation | [Codex](codex.md#speed) |
| **Open Codex Command Menu** | yes, while a Codex program is found, in a trusted workspace | VS Code's **Show All Commands** (Ctrl+Shift+P, Cmd+Shift+P on macOS), which it opens, as Codex's command of that name does | [Codex](codex.md#commands) |
| **Focus the Message Box** | no | Cmd+Esc on macOS, Ctrl+Esc on Linux, Alt+Y on Windows, in an editor (with its selected lines as an @-reference), the welcome page, an empty editor group, a list, a text box or the terminal | [Chat pages](chat.md#commands) |
| **Back to the Editor** | no | Cmd+Esc on macOS, Ctrl+Esc on Linux, Alt+Y on Windows, in a chat tab or the Agent Tower Chat view | [Chat pages](chat.md#commands) |
| **Go to Next Prompt** | no | Ctrl+Alt+Down (Cmd+Alt+Down on macOS) in a chat tab or the Agent Tower Chat view | [Chat pages](chat.md#commands) |
| **Go to Previous Prompt** | no | Ctrl+Alt+Up (Cmd+Alt+Up on macOS) in a chat tab or the Agent Tower Chat view | [Chat pages](chat.md#commands) |
| **Focus Last Message** | yes, in a trusted workspace |  | [Chat pages](chat.md#commands) |
| **Find in Conversation** | no | Ctrl+F (Cmd+F on macOS) in a chat tab with the keyboard outside its page, such as on the tab's title | [Chat pages](chat.md#finding-your-way-in-a-conversation) |
| **Insert @-Mention Reference** | no | Alt+K in an editor | [Chat pages](chat.md#commands) |
| **Add to Conversation** | no | The right-click menus of a file or folder in the Explorer and of a changed file in the Source Control view, and the editor's right-click menu unless the chat page you used last is a Codex conversation's | [Chat pages](chat.md#commands) |
| **Add to Codex Chat** | no | The editor's right-click menu, while the chat page used last is a Codex conversation's | [Codex](codex.md#commands) |
| **Fix with Agent Tower** | no | The editor's quick fixes on an error or a warning; a failed test's message | [Chat pages](chat.md#commands) |
| **Agent Tower: Add Cell to Chat** | no | A notebook cell's title bar | [Chat pages](chat.md#commands) |
| **Resolve Merge Conflicts** | no | The title bar of a file with merge conflicts; the Merge Changes group of the Source Control view | [Chat pages](chat.md#commands) |
| **Allow Once** | no | The title bar of the diff an OpenCode, Antigravity or Codex permission request opens | [Chat pages](chat.md#commands) |
| **Allow in This Project** | no | The title bar of the diff an OpenCode or Antigravity permission request opens | [Chat pages](chat.md#commands) |
| **Allow All Edits** | no | The title bar of the diff a Codex permission request opens | [Codex](codex.md#permissions-and-approvals) |
| **Deny** | no | The title bar of the diff an OpenCode, Antigravity or Codex permission request opens | [Chat pages](chat.md#commands) |
| **Accept Proposed Changes** | no | The title bar of the diff a Claude Code permission request opens | [Claude Code](claude.md#requests-to-change-a-file) |
| **Reject Proposed Changes** | no | The title bar of the diff a Claude Code permission request opens | [Claude Code](claude.md#requests-to-change-a-file) |
| **Review Session Changes** | no | The `+N −M` button in a Claude Code conversation's header | [Claude Code](claude.md#changed-files) |
| **Show Latest Changes** | no | The title bar of a Claude Code conversation's changes | [Claude Code](claude.md#changed-files) |
| **Accept Change at Cursor** | no | The context menu of the diff a Claude Code request to edit a file opens | [Claude Code](claude.md#requests-to-change-a-file) |
| **Reject Change at Cursor** | no | The context menu of the diff a Claude Code request to edit a file opens | [Claude Code](claude.md#requests-to-change-a-file) |
| **Accept this change** | no | The bar under a change in the diff a Claude Code request to edit a file opens | [Claude Code](claude.md#requests-to-change-a-file) |
| **Reject this change** | no | The bar under a change in the diff a Claude Code request to edit a file opens | [Claude Code](claude.md#requests-to-change-a-file) |

Every command's title in the Command Palette starts with `Agent Tower: `.
