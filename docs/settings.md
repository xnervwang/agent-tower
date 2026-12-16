# Settings and commands

Every Agent Tower setting and command, with the chapter that explains it. In VS Code's Settings editor, search for `agentTower` to find the settings under **Agent Tower**.

## Settings

| Setting | Default | Explained in |
| --- | --- | --- |
| `agentTower.tokenMode` | `all` | [Token costs](token-costs.md#choose-a-token-mode) |
| `agentTower.skillSearch` | `auto` | [Skill search](skill-search.md#settings) |
| `agentTower.workPlanView` | `true` | [Work plan](work-plan.md#settings) |
| `agentTower.conversationsView` | `true` | [Conversations panel](conversations-panel.md#settings), [Notifications and the status bar](notifications.md#see-which-conversations-need-you) |
| `agentTower.notifications.enabled` | `true` | [Notifications and the status bar](notifications.md#turn-notifications-off) |
| `agentTower.notifications.finished` | `true` | [Notifications and the status bar](notifications.md#turn-notifications-off) |
| `agentTower.notifications.waiting` | `true` | [Notifications and the status bar](notifications.md#turn-notifications-off) |
| `agentTower.webviewRequestLimit` | `ask` | [VS Code's request limit](request-limit.md#when-agent-tower-asks) |
| `agentTower.sessions.archiveAfterDays` | `14` | [Archive and delete conversations](archive-and-delete.md#what-the-list-archives-and-deletes-on-its-own) |
| `agentTower.sessions.deleteArchived` | `true` | [Archive and delete conversations](archive-and-delete.md#what-the-list-archives-and-deletes-on-its-own) |
| `agentTower.sessions.deleteAfterDays` | `90` | [Archive and delete conversations](archive-and-delete.md#what-the-list-archives-and-deletes-on-its-own) |
| `agentTower.sessions.claudeCleanupMarginDays` | `14` | [Archive and delete conversations](archive-and-delete.md#claude-codes-own-cleanup-of-old-conversations) |
| `agentTower.sessions.recentlyClosed` | `10` | [Conversations sidebar](conversations.md#reopen-a-closed-conversation) |
| `agentTower.sessions.hideBackground` | `true` | [Organize conversations](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations) |
| `agentTower.temporaryConversations.deleteAfterMinutes` | `10` | [Temporary conversations](temporary-conversations.md#after-you-close-it) |
| `agentTower.messages.maxInARow` | `5` | [Messages between conversations](messages.md#limit-messages-in-a-row) |
| `agentTower.chat.model` | empty | [Chat pages](chat.md#settings) |
| `agentTower.chat.openCodeModels` | `auto` | [Chat pages](chat.md#settings) |
| `agentTower.chat.autosave` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.attachOpenFile` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.attachSelection` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.useCtrlEnterToSend` | `false` | [Chat pages](chat.md#settings) |
| `agentTower.chat.codex.composerEnterBehavior` | `enter` | [Chat pages](chat.md#settings) |
| `agentTower.chat.contextUsageThreshold` | `0` | [Chat pages](chat.md#settings) |
| `agentTower.chat.escapeStops` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.hideOnboarding` | `false` | [Chat pages](chat.md#settings) |
| `agentTower.chat.respectGitIgnore` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.showFixActions` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.opencode.path` | empty | [Chat pages](chat.md#settings) |
| `agentTower.chat.opencode.askPermissions` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.opencode.environment` | `{}` | [Chat pages](chat.md#settings) |
| `agentTower.chat.todoList` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.bedrock.profile` | empty | [Chat pages](chat.md#settings) |
| `agentTower.chat.bedrock.region` | empty | [Chat pages](chat.md#settings) |
| `agentTower.chat.engine` | `auto` | [Chat pages](chat.md#settings) |
| `agentTower.chat.claude.channels` | `[{"name": "Claude Code"}]` | [Chat pages](chat.md#settings) |
| `agentTower.chat.rememberModelPerConversation` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.rememberEffortPerConversation` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.claude.usePythonEnvironment` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.codex.channels` | `[{"name": "Codex"}]` | [Chat pages](chat.md#settings) |
| `agentTower.chat.codex.contextWindow` | `{}` | [Chat pages](chat.md#settings) |
| `agentTower.chat.codex.skillsListBudget` | `0` | [Chat pages](chat.md#settings) |
| `agentTower.chat.codex.disabledSkills` | `[]` | [Chat pages](chat.md#settings) |
| `agentTower.chat.codex.followUpQueueMode` | `queue` | [Chat pages](chat.md#settings) |
| `agentTower.chat.codex.conversationDetailMode` | `STEPS_COMMANDS` | [Chat pages](chat.md#settings) |
| `agentTower.chat.codex.reviewDelivery` | `inline` | [Chat pages](chat.md#settings) |
| `agentTower.chat.codex.wakeUps` | `true` | [Token costs](token-costs.md#what-each-feature-adds) |
| `agentTower.chat.codex.detachedEndNotices` | `true` | [Token costs](token-costs.md#what-each-feature-adds) |
| `agentTower.chat.claude.detachedEndNotices` | `true` | [Token costs](token-costs.md#what-each-feature-adds) |
| `agentTower.chat.claude.initialPermissionMode` | empty (last used) | [Chat pages](chat.md#settings) |
| `agentTower.chat.claude.allowDangerouslySkipPermissions` | `false` | [Chat pages](chat.md#settings) |
| `agentTower.chat.claude.processWrapper` | empty | [Chat pages](chat.md#settings) |
| `agentTower.chat.claude.disableLoginPrompt` | `false` | [Chat pages](chat.md#settings) |
| `agentTower.chat.workPlan` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.workPlanOfferMinTurns` | `3` | [Chat pages](chat.md#settings) |
| `agentTower.chat.workPlanOfferMinToolCalls` | `25` | [Chat pages](chat.md#settings) |
| `agentTower.chat.workPlanQuietWhenReplyMatches` | empty | [Chat pages](chat.md#settings) |
| `agentTower.chat.planBar` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.conversationLinks` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.replyImages` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.supervisorBadgeLanguage` | `auto` | [Chat pages](chat.md#settings) |
| `agentTower.chat.foldedMessageLines` | `8` | [Chat pages](chat.md#settings) |
| `agentTower.chat.focusView` | `false` | [Chat pages](chat.md#settings) |
| `agentTower.chat.preferredLocation` | `panel` | [Chat pages](chat.md#settings) |
| `agentTower.chat.tabBarButton` | `tab` | [Chat pages](chat.md#settings) |
| `agentTower.chat.openOnStartup` | `false` | [Chat pages](chat.md#settings) |
| `agentTower.chat.userMessageColor` | empty | [Chat pages](chat.md#settings) |
| `agentTower.chat.timestamps` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.turnFigures` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.replyDuration` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.conversationNavigation` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.userMessageEdge` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.infoButton` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.lowContextOutline` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.contextMeter` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.contextShare` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.cost` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.modelName` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.subAgentTags` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.focusViewButton` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.viewFilter` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.detachedCommands` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.backgroundSessions` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.lockEditorGroups` | `true` | [Chat pages](chat.md#open-a-conversation) |
| `agentTower.chat.openSessionsInActiveGroup` | `false` | [Chat pages](chat.md#open-a-conversation) |
| `agentTower.chat.scrollToBottomOnSend` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.spinnerVerbs` | `{"mode": "append", "verbs": []}` | [Chat pages](chat.md#settings) |
| `agentTower.chat.chime` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.chimeButton` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.reopenDroppedTabs` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.enableNewConversationShortcut` | `false` | [Chat pages](chat.md#settings) |
| `agentTower.chat.promptSuggestions` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.reopenClosedSessionShortcut` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.codex.commentCodeLens` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.runInBackground` | `true` | [Chat pages](chat.md#conversations-in-the-background) |
| `agentTower.chat.pinPrompt` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.conversationBrief` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.tellOpenCodeYourTimeZone` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.tellClaudeYourTimeZone` | `true` | [Chat pages](chat.md#settings) |
| `agentTower.chat.tellCodexYourTimeZone` | `true` | [Token costs](token-costs.md#what-each-feature-adds) |

`agentTower.tokenMode`, `agentTower.skillSearch` and `agentTower.webviewRequestLimit` are user settings; the others can also be set for a workspace.

## Commands

| Command | In the Command Palette | Where else | Explained in |
| --- | --- | --- | --- |
| **Agent Tower: Refresh** | yes | The Work plan view's title bar | [Work plan](work-plan.md#open-the-plan-file) |
| **Agent Tower: Open the Work Plan File** | yes | The Work plan view's title bar, a row's right-click menu | [Work plan](work-plan.md#open-the-plan-file) |
| **Agent Tower: Show Conversations** | yes | The Work plan view's title bar, a click on the **Conversations** status bar entry while `agentTower.conversationsView` is on | [Conversations panel](conversations-panel.md#the-conversations-view) |
| **Agent Tower: Show Status** | yes | | [Getting started](getting-started.md#check-that-it-works) |
| **Agent Tower: Settings** | yes | | [Settings and commands](settings.md#settings) |
| **Agent Tower: Put Back VS Code's Request Limit** | yes, also when no extension that uses Agent Tower is installed | | [VS Code's request limit](request-limit.md#put-the-limit-back) |
| **Agent Tower: Choose the Token Mode** | yes | A click on the token mode entry in the status bar | [Token costs](token-costs.md#choose-a-token-mode) |
| **Agent Tower: Show a Row of the Work Plan** | no | A click on a row of the Work plan view | [Work plan](work-plan.md#look-at-a-row) |
| **Agent Tower: Answer a Question** | no | A click on a question in the Conversations view | [Conversations panel](conversations-panel.md#answer-a-question) |
| **Agent Tower: Go to a Conversation** | no | A click on a doing row in the Conversations view, a waiting row's link, a plan bar's supervisor label | [Work plan](work-plan.md#rows-that-wait-for-something) |
| **Agent Tower: Show Where a Conversation Stands** | no | A click on a conversation in the Conversations view | [Conversations panel](conversations-panel.md#see-where-a-conversation-stands) |
| **Agent Tower: Go to the Conversation** | no | The arrow at the end of a conversation's row in the Conversations view | [Conversations panel](conversations-panel.md#the-conversations-view) |
| **Agent Tower: Show the Conversations That Need You** | yes | A click on the **Conversations** status bar entry while `agentTower.conversationsView` is off | [Notifications and the status bar](notifications.md#see-which-conversations-need-you) |
| **Agent Tower: Open a Conversation That Needs You** | no | **Open** on a notification | [Notifications and the status bar](notifications.md#open-the-conversation-from-a-notification) |
| **Agent Tower: Show a Conversation's Work Plan** | no | A click on a plan bar | [Plan bar](plan-bar.md#read-the-bar) |
| **Agent Tower: Answer a Question in a Conversation's Plan** | no | `to decide` on a plan bar, a question row in the Work plan view | [Plan bar](plan-bar.md#read-the-bar) |
| **Agent Tower: Write About This Row in Its Conversation** | no | The pen at the end of a row in the Work plan view | [Work plan](work-plan.md#write-about-a-row-in-its-conversation) |
| **Agent Tower: Search Conversations** | yes | The Conversations sidebar's title bar | [Conversations sidebar](conversations.md#narrow-the-list) |
| **Agent Tower: Choose the Agents Shown** | yes | The Conversations sidebar's title bar | [Conversations sidebar](conversations.md#narrow-the-list) |
| **New Session** | no | The plus button in the Conversations sidebar's title bar | [Conversations sidebar](conversations.md#start-a-conversation) |
| **New Group** | yes, as **Agent Tower: New Group**, in a trusted workspace | The folder button in the Conversations sidebar's title bar | [Organize conversations](organize-conversations.md#group-conversations) |
| **Agent Tower: Reopen Closed Conversation** | yes | The Conversations sidebar's `...` menu; Ctrl+Shift+T (Cmd+Shift+T on macOS) when the last thing closed in the window was a conversation | [Conversations sidebar](conversations.md#reopen-a-closed-conversation) |
| **Agent Tower: Find Conversation by Title or ID...** | yes | The Conversations sidebar's `...` menu | [Conversations sidebar](conversations.md#jump-to-a-conversation-by-title-or-id) |
| **Agent Tower: Next Conversation** | yes | | [Conversations sidebar](conversations.md#jump-to-a-conversation-by-title-or-id) |
| **Agent Tower: Previous Conversation** | yes | | [Conversations sidebar](conversations.md#jump-to-a-conversation-by-title-or-id) |
| **Agent Tower: New Temporary Conversation** | yes | | [Temporary conversations](temporary-conversations.md#start-a-temporary-conversation) |
| **New Conversation** | yes | | [Chat pages](chat.md#commands) |
| **Open Walkthrough** | yes, in a trusted workspace | VS Code's Welcome page, under Walkthroughs | [Chat pages](chat.md#on-the-chat-page) |
| **Agent Tower: Open** | no | The button with the OpenCode mark in an editor's title bar; **Agent Tower** at the right of the status bar | [Chat pages](chat.md#commands) |
| **New Conversation with the Agent Shown** | no | Ctrl+N (Cmd+N on macOS) in a chat tab or the Agent Tower Chat view, but for Codex's, while `agentTower.chat.enableNewConversationShortcut` is on; Cmd+Shift+Esc on macOS, Ctrl+Shift+Esc on Linux, Shift+Alt+Y on Windows, anywhere, the terminal included, opening a [chat tab](chat.md) | [Chat pages](chat.md#commands) |
| **New OpenCode Conversation** | yes | | [Chat pages](chat.md#commands) |
| **New Claude Code Conversation** | yes | | [Chat pages](chat.md#commands) |
| **New Codex Conversation in a Tab** | yes | The button with the Codex mark in an editor's title bar, once Codex's program has been found | [Chat pages](chat.md#commands) |
| **New Chat in ChatGPT Sidebar** | yes | Ctrl+N (Cmd+N on macOS) in the message box of a Codex chat tab | [Chat pages](chat.md#commands) |
| **Open Codex** | yes | | [Chat pages](chat.md#commands) |
| **Open Codex Sidebar** | yes, once Codex's program has been found | The button with the Codex mark in an editor's title bar, with `agentTower.chat.tabBarButton` set to `sidebar` | [Chat pages](chat.md#commands) |
| **Add File to Codex Chat** | yes, with an editor open and a Codex chat page used last | A file tab's right-click menu, while the chat page used last is a Codex conversation's | [Chat pages](chat.md#commands) |
| **Implement with Codex** | no | The link above a TODO comment in a file | [Chat pages](chat.md#commands) |
| **Session History** | yes | The history button in the title bar of the Agent Tower Chat view | [Chat pages](chat.md#commands) |
| **Hide Session History** | yes, while the view's list is open | The history button in the title bar of the Agent Tower Chat view, while the list is open | [Chat pages](chat.md#commands) |
| **New Conversation in the Sidebar** | yes | The plus button in the title bar of the Agent Tower Chat view | [Chat pages](chat.md#commands) |
| **Open in New Window** | yes | | [Chat pages](chat.md#commands) |
| **Open in Primary Editor** | yes | | [Chat pages](chat.md#commands) |
| **Open the Chat Sidebar** | yes | The button in an editor's title bar, with `agentTower.chat.tabBarButton` set to `sidebar` | [Chat pages](chat.md#commands) |
| **Close the Sidebar's Conversation** | yes, while the sidebar shows a conversation | The close button in the title bar of the Agent Tower Chat view | [Chat pages](chat.md#commands) |
| **Open Conversation** | yes | `Open in Agent Tower Chat` in the menu of a Claude Code or Codex row in the Conversations sidebar | [Chat pages](chat.md#commands) |
| **Rename Conversation** | yes, with a chat tab in front | A chat tab's right-click menu; the `...` menu of the editor title; the chat page's right-click menu | [Chat pages](chat.md#commands) |
| **Fork Conversation** | yes, with a chat tab in front | A chat tab's right-click menu; the `...` menu of the editor title; the chat page's right-click menu | [Chat pages](chat.md#commands) |
| **Mark as Unread** | yes, with a chat tab in front | A chat tab's right-click menu; the chat page's right-click menu | [Chat pages](chat.md#commands) |
| **Add to Group...** | yes, with a chat tab in front | The chat page's right-click menu | [Chat pages](chat.md#commands) |
| **Copy Link** | no | The chat page's right-click menu on a link | [Chat pages](chat.md#commands) |
| **Open in Integrated Browser** | no | The chat page's right-click menu on a web link | [Chat pages](chat.md#commands) |
| **Reveal in Explorer View** | no | The chat page's right-click menu on a link to a file | [Chat pages](chat.md#commands) |
| **Quote Reply Text** | no | The chat page's right-click menu on words selected in a reply | [Chat pages](chat.md#commands) |
| **Ask Side Question About Reply Text** | no | The chat page's right-click menu on words selected in a reply, in a Claude Code conversation | [Chat pages](chat.md#commands) |
| **Archive Conversation** | yes, with a chat tab in front | A chat tab's right-click menu; the `...` menu of the editor title; `/archive` on the chat page of a Claude Code or OpenCode conversation | [Chat pages](chat.md#commands) |
| **Set Goal...** | yes, with a chat tab in front | `/goal <objective>` in a Codex conversation | [Chat pages](chat.md#commands) |
| **Pause Goal** | yes, with a chat tab in front | A Codex conversation's row in the session list | [Chat pages](chat.md#commands) |
| **Resume Goal** | yes, with a chat tab in front | A Codex conversation's row in the session list | [Chat pages](chat.md#commands) |
| **Clear Goal** | yes, with a chat tab in front | A Codex conversation's row in the session list | [Chat pages](chat.md#commands) |
| **Install the Work Plan Plugin into Codex** | yes | The row above a Codex conversation's plan, when the plugin is not installed | [Chat pages](chat.md#commands) |
| **Stop Loading the Work Plan Plugin in Codex** | yes | | [Chat pages](chat.md#commands) |
| **Trust the Work Plan Hooks in Codex** | yes | The row above a Codex conversation's plan, when its hooks are not trusted | [Chat pages](chat.md#commands) |
| **Install the Work Plan Plugin into Claude Code** | yes | | [Chat pages](chat.md#commands) |
| **Stop Loading the Work Plan Plugin in Claude Code** | yes | | [Chat pages](chat.md#commands) |
| **Choose Model for New Conversations** | yes | | [Chat pages](chat.md#commands) |
| **Test OpenCode Connection** | yes | | [Chat pages](chat.md#commands) |
| **Download OpenCode 2.4.1** | yes | | [Chat pages](chat.md#commands) |
| **Set Amazon Bedrock API Key** | yes | | [Chat pages](chat.md#commands) |
| **Clear Amazon Bedrock API Key** | yes | | [Chat pages](chat.md#commands) |
| **Download Python for Work Plans** | yes | | [Chat pages](chat.md#commands) |
| **Look for Python Again for Work Plans** | yes | | [Chat pages](chat.md#commands) |
| **Show MCP Servers** | yes | | [Chat pages](chat.md#commands) |
| **Show Logs** | yes | | [Chat pages](chat.md#commands) |
| **Stop Background Conversations** | yes | | [Chat pages](chat.md#conversations-in-the-background) |
| **Restart Background Host** | yes | | [Chat pages](chat.md#conversations-in-the-background) |
| **Toggle Focus View** | yes, with a chat tab in front | Ctrl+Alt+F in a chat tab; the **Focus** button under the message box | [Chat pages](chat.md#commands) |
| **Connect a Model Provider** | yes | `Connect a provider…` in a chat tab's model list | [Chat pages](chat.md#commands) |
| **Sign In to Claude Code or Codex** | yes | **Sign in** in Claude Code's or Codex's part of Account & usage, while it needs a sign-in and has none | [Chat pages](chat.md#commands) |
| **Codex Settings** | yes | `/settings` in a Codex conversation | [Chat pages](chat.md#commands) |
| **Open Codex config.toml** | yes | **Open config.toml** in Codex Settings | [Chat pages](chat.md#commands) |
| **Log Out of Codex** | yes | **Log out** in Codex's part of Account & usage, while Codex is signed in with a ChatGPT account or an API key | [Chat pages](chat.md#commands) |
| **Log Out of Claude Code** | yes | **Log out** in Claude Code's part of Account & usage, with a claude.ai account or a Console account | [Chat pages](chat.md#commands) |
| **Claude Code Account and Usage** | yes | **View details** in Claude Code's part of Account & usage; `/usage` in a Claude Code conversation | [Chat pages](chat.md#commands) |
| **Open Claude Code in Terminal** | yes | **Open Claude in Terminal** in a Claude Code conversation's command menu, and `/terminal` there | [Chat pages](chat.md#commands) |
| **Cycle Codex Speed** | yes | The **Speed** rows of a Codex conversation's model list; `/fast` and the other speeds in a Codex conversation | [Chat pages](chat.md#commands) |
| **Open Codex Command Menu** | yes, while a Codex program is found | VS Code's **Show All Commands** (Ctrl+Shift+P, Cmd+Shift+P on macOS), which it opens, as Codex's command of that name does | [Chat pages](chat.md#commands) |
| **Focus the Message Box** | yes | Cmd+Esc on macOS, Ctrl+Esc on Linux, Alt+Y on Windows, in an editor (with its selected lines as an @-reference), the welcome page, an empty editor group, a list, a text box or the terminal | [Chat pages](chat.md#commands) |
| **Back to the Editor** | no | Cmd+Esc on macOS, Ctrl+Esc on Linux, Alt+Y on Windows, in a chat tab or the Agent Tower Chat view | [Chat pages](chat.md#commands) |
| **Go to Next Prompt** | yes | Ctrl+Alt+Down (Cmd+Alt+Down on macOS) in a chat tab or the Agent Tower Chat view | [Chat pages](chat.md#commands) |
| **Go to Previous Prompt** | yes | Ctrl+Alt+Up (Cmd+Alt+Up on macOS) in a chat tab or the Agent Tower Chat view | [Chat pages](chat.md#commands) |
| **Focus Last Message** | yes | | [Chat pages](chat.md#commands) |
| **Find in Conversation** | no | Ctrl+F (Cmd+F on macOS) in a chat tab with the keyboard outside its page, such as on the tab's title | [Chat pages](chat.md#commands) |
| **Insert @-Mention Reference** | yes, with an editor open | Alt+K in an editor | [Chat pages](chat.md#commands) |
| **Add to Conversation** | yes, with an editor open | The right-click menus of a file or folder in the Explorer and of a changed file in the Source Control view, and the editor's right-click menu unless the chat page you used last is a Codex conversation's | [Chat pages](chat.md#commands) |
| **Add to Codex Chat** | yes, with an editor open and a Codex chat page used last | The editor's right-click menu, while the chat page used last is a Codex conversation's | [Chat pages](chat.md#commands) |
| **Fix with Agent Tower** | no | The editor's quick fixes on an error or a warning; a failed test's message | [Chat pages](chat.md#commands) |
| **Agent Tower: Add Cell to Chat** | yes, in a notebook | A notebook cell's title bar | [Chat pages](chat.md#commands) |
| **Resolve Merge Conflicts** | yes | The title bar of a file with merge conflicts; the Merge Changes group of the Source Control view | [Chat pages](chat.md#commands) |
| **Allow Once** | yes, in such a diff | The title bar of the diff an OpenCode or Codex permission request opens | [Chat pages](chat.md#commands) |
| **Allow in This Project** | no | The title bar of the diff an OpenCode or Codex permission request opens | [Chat pages](chat.md#commands) |
| **Deny** | yes, in such a diff | The title bar of the diff an OpenCode or Codex permission request opens | [Chat pages](chat.md#commands) |
| **Accept Proposed Changes** | yes, in such a diff | The title bar of the diff a Claude Code permission request opens | [Chat pages](chat.md#commands) |
| **Reject Proposed Changes** | yes, in such a diff | The title bar of the diff a Claude Code permission request opens | [Chat pages](chat.md#commands) |
| **Review Session Changes** | yes | | [Chat pages](chat.md#what-a-claude-code-conversation-shows) |
| **Show Latest Changes** | no | The title bar of a Claude Code conversation's changes | [Chat pages](chat.md#what-a-claude-code-conversation-shows) |
| **Accept Change at Cursor** | yes, in such a diff | The context menu of the diff a Claude Code request to edit a file opens | [Chat pages](chat.md#commands) |
| **Reject Change at Cursor** | yes, in such a diff | The context menu of the diff a Claude Code request to edit a file opens | [Chat pages](chat.md#commands) |
| **Accept this change** | no | The bar under a change in the diff a Claude Code request to edit a file opens | [Chat pages](chat.md#commands) |
| **Reject this change** | no | The bar under a change in the diff a Claude Code request to edit a file opens | [Chat pages](chat.md#commands) |

You see the commands marked "yes" whose rows link to [Chat pages](chat.md#commands) in the Command Palette only in a trusted workspace, with `Agent Tower: ` before each title. It lists the other commands marked "yes" in every window, with or without an extension that uses Agent Tower.
