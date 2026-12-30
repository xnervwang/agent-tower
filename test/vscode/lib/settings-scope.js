// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where each of Agent Tower's settings can be set, according to its scope in package.json as VS Code enforces it, for
 * the settings-scope step of the core window test (steps/settings-scope.js): an application setting only in the user
 * settings, a machine one in the user settings or the remote machine's, a window one in those or in a workspace's. Each
 * setting is listed here on purpose, so that a scope changed in package.json without changing this list fails the step:
 * the list records what was decided for each (whether it follows the extension it replaces, and why).
 * test/parts/00-parse.js compares it with package.json too, so that a setting added there without a line here fails
 * without a window.
 */
const APPLICATION = Object.freeze([
  'agentTower.tokenMode',
  'agentTower.skillSearch',
  'agentTower.webviewRequestLimit',
  /* Beside the supervisors' table, which every window shares (src/supervisors/notice-batch.js). */
  'agentTower.supervisors.noticeBatchMinutes',
  /* As Claude Code's own claudeCode.systemNotifications: the notifications show on the computer the user sits at, a
     remote window's too (src/system-notices.js). */
  'agentTower.systemNotifications',
  'agentTower.chat.openCodeModels',
  'agentTower.chat.scheduledTasks',
  'agentTower.chat.scheduledNewConversations',
  /* Read by the background process through enabled.json as `commands`, one value for the machine. */
  'agentTower.chat.scheduledCommands',
  /* Read by the background process through enabled.json, one value for the machine (src/scheduled-tasks/enabled.js). */
  'agentTower.chat.scheduledTasksRemoveOneTimeAfterDays',
  /* Read by the background process through resume-turns.json, one value for the machine (src/agent-host/resume-notice.js). */
  'agentTower.chat.resumeInterruptedTurns',
  'agentTower.chat.attachOpenFile',
  'agentTower.chat.attachSelection',
  'agentTower.chat.contextUsageThreshold',
  'agentTower.chat.escapeStops',
  'agentTower.chat.replyStreaming',
  'agentTower.chat.typingDelay',
  'agentTower.chat.typingDelayLogAbove',
  'agentTower.chat.showFixActions',
  'agentTower.chat.todoList',
  'agentTower.chat.codex.contextWindow',
  'agentTower.chat.codex.skillsListBudget',
  'agentTower.chat.codex.disabledSkills',
  'agentTower.chat.codex.conversationDetailMode',
  'agentTower.chat.codex.wakeUps',
  'agentTower.chat.codex.detachedEndNotices',
  'agentTower.chat.claude.detachedEndNotices',
  'agentTower.chat.opencode.wakeUps',
  'agentTower.chat.opencode.detachedEndNotices',
  'agentTower.chat.workPlan',
  'agentTower.chat.replyImages',
  'agentTower.chat.focusView',
  'agentTower.chat.scrollToBottomOnSend',
  'agentTower.chat.workPlanOfferMinTurns',
  'agentTower.chat.workPlanOfferMinToolCalls',
  'agentTower.chat.workPlanQuietWhenReplyMatches',
  'agentTower.chat.pinPrompt',
  'agentTower.chat.transcriptWidth',
  'agentTower.chat.conversationBrief',
  'agentTower.chat.resources',
  'agentTower.chat.scheduleTools',
  'agentTower.chat.tellOpenCodeYourTimeZone',
  'agentTower.chat.tellClaudeYourTimeZone',
  'agentTower.chat.tellCodexYourTimeZone',
  'agentTower.chat.tellAntigravityYourTimeZone',
]);
const MACHINE = Object.freeze([
  'agentTower.chat.opencode.path',
  'agentTower.chat.opencode.askPermissions',
  'agentTower.chat.opencode.environment',
  'agentTower.chat.bedrock.profile',
  'agentTower.chat.bedrock.region',
  'agentTower.chat.claude.channels',
  'agentTower.chat.claude.initialPermissionMode',
  'agentTower.chat.claude.processWrapper',
  'agentTower.chat.codex.channels',
  'agentTower.chat.antigravity.channels',
]);
const WINDOW = Object.freeze([
  /* As Codex's own chatgpt.followUpQueueMode and chatgpt.reviewDelivery, which a workspace can set. */
  'agentTower.chat.codex.followUpQueueMode',
  'agentTower.chat.codex.reviewDelivery',
  'agentTower.workPlanView',
  'agentTower.conversationsView',
  'agentTower.notifications.enabled',
  'agentTower.notifications.finished',
  'agentTower.notifications.waiting',
  'agentTower.sessions.archiveAfterDays',
  'agentTower.sessions.deleteArchived',
  'agentTower.sessions.deleteAfterDays',
  'agentTower.sessions.claudeCleanupMarginDays',
  'agentTower.sessions.recentlyClosed',
  'agentTower.sessions.hideBackground',
  'agentTower.sessions.newConversationAgents',
  'agentTower.temporaryConversations.deleteAfterMinutes',
  'agentTower.messages.maxPerTenMinutes',
  /* The model and effort of each agent's new conversations, which may differ by workspace as the one model setting
     before them could. */
  'agentTower.chat.claudeNewConversationModel',
  'agentTower.chat.claudeNewConversationEffort',
  'agentTower.chat.codexNewConversationModel',
  'agentTower.chat.codexNewConversationEffort',
  'agentTower.chat.antigravityNewConversationModel',
  'agentTower.chat.antigravityNewConversationEffort',
  'agentTower.chat.openCodeNewConversationModel',
  'agentTower.chat.openCodeNewConversationEffort',
  'agentTower.chat.autosave',
  'agentTower.chat.hideOnboarding',
  'agentTower.chat.dailyTip',
  'agentTower.chat.respectGitIgnore',
  'agentTower.chat.useCtrlEnterToSend',
  'agentTower.chat.ctrlJInsertsNewline',
  'agentTower.chat.codex.composerEnterBehavior',
  'agentTower.chat.engine',
  'agentTower.chat.claude.usePythonEnvironment',
  'agentTower.chat.claude.disableLoginPrompt',
  'agentTower.chat.planBar',
  'agentTower.chat.conversationLinks',
  'agentTower.chat.supervisorBadgeLanguage',
  'agentTower.chat.foldedMessageLines',
  'agentTower.chat.userMessageColor',
  'agentTower.chat.preferredLocation',
  'agentTower.chat.tabBarButton',
  'agentTower.chat.openOnStartup',
  'agentTower.chat.timestamps',
  'agentTower.chat.turnFigures',
  'agentTower.chat.replyDuration',
  'agentTower.chat.conversationNavigation',
  'agentTower.chat.userMessageEdge',
  'agentTower.chat.infoButton',
  'agentTower.chat.contextMeter',
  'agentTower.chat.codex.contextMeter',
  'agentTower.chat.contextShare',
  'agentTower.chat.cost',
  'agentTower.chat.modelName',
  'agentTower.chat.subAgentTags',
  'agentTower.chat.focusViewButton',
  'agentTower.chat.viewFilter',
  'agentTower.chat.detachedCommands',
  'agentTower.chat.backgroundSessions',
  'agentTower.chat.lockEditorGroups',
  'agentTower.chat.openSessionsInActiveGroup',
  'agentTower.chat.spinnerVerbs',
  'agentTower.chat.lowContextOutline',
  'agentTower.chat.chime',
  'agentTower.chat.chimeButton',
  'agentTower.chat.runInBackground',
  'agentTower.chat.reopenDroppedTabs',
  'agentTower.chat.promptSuggestions',
  'agentTower.chat.enableNewConversationShortcut',
  'agentTower.chat.reopenClosedSessionShortcut',
  'agentTower.chat.commentCodeLens',
]);
const SCOPES = Object.freeze(Object.fromEntries([...APPLICATION.map((k) => [k, 'application']), ...MACHINE.map((k) => [k, 'machine']),
  ...WINDOW.map((k) => [k, 'window'])]));

module.exports = { APPLICATION, MACHINE, WINDOW, SCOPES };
