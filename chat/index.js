// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Activation registers the commands, the chat editor, this extension's conversation source for Agent Tower, and the
 * listeners. The agent (OpenCode, through src/host/backend.js and src/opencode/) starts when the first conversation
 * needs it, and a conversation's history is read when its tab opens. In Restricted Mode not even that: start() waits until the
 * workspace is trusted (src/host/trust-gate.js).
 *
 *   src/host/chat-editor.js       a chat tab is the custom editor agentTower.chat.chat of agenttowerchat-session:/<session id>
 *   src/host/chat-group.js        the editor group a conversation opens in
 *   src/host/chat-sidebar.js      the chat page in the side bar, one conversation of any agent at a time
 *   src/host/history-list.js      the list of conversations a chat page opens over itself, also from the sidebar's title bar
 *   src/host/session-manager.js   the conversations open in this window, one window each (src/host/locks.js)
 *   src/host/provider-config.js   the settings OpenCode starts with, the Bedrock API key
 *   src/host/models.js            the models OpenCode offers, and the picker
 *   src/host/agenttower-source.js  the conversations as a source of Agent Tower
 *   src/host/work-plan.js         copies the work plan plugin for OpenCode, finds Python for it, writes its settings
 *   src/host/file-search.js       the workspace files the chat page's @ list offers
 *   src/host/selection.js         the editor selection the chat page can send along
 *   src/host/plan-bar.js          the plan bar above each chat page's input box, from Agent Tower's summary
 *   src/host/window-states.js     every window's open conversations, for Agent Tower's listAllConversations()
 *   src/host/reply-file.js        each conversation's latest reply beside its plan, for a steward to read
 *   src/host/model-file.js        each conversation's model beside its plan, for a supervisor to read
 *   src/host/set-model.js         a conversation's model changed at a supervisor's request (Agent Tower setModel)
 *   src/host/steward.js           which stewards look after each conversation, and the handoffs to them
 *   src/host/supervisor-marks.js  which conversations are supervisors, for their gold crown icons on their tabs and in Agent Tower
 *   src/host/program-runs.js      whether a conversation's own program runs, which fills its tab's icon and its rows' icons
 *   src/host/unwatched.js         notices to a conversation's lead when a plan row waits on something outside it
 *   src/host/temporary.js         Agent Tower's temporary conversations: which tabs get an hourglass, and deleting them
 *   src/host/unread-marks.js      Mark as Unread on a chat tab: the envelope on the tab until the user looks again
 *   src/host/rewind.js            rewinding a conversation to before one of the user's messages
 *   src/host/ide-context.js       the IDE context a Codex conversation's messages carry while its toggle is on
 *   src/host/reply-images.js      reads the local image files a reply shows
 *   src/host/conversation-links.js   links to the conversations a reply names
 *   src/host/trust-gate.js        what the commands, the chat tabs and the view do before the workspace is trusted
 *   src/host/opencode-download.js    downloading OpenCode when none is found
 *   src/host/provider-login.js    OpenCode's sign-in wizard in a terminal, and the restart that follows it
 *   src/host/mentions.js          the @ references that editor commands put in a message box
 *   src/host/fix-actions.js       Fix with Agent Tower among the editor's quick fixes
 *   src/host/auto-edit.js         the Edit automatically permission mode of each conversation
 *   src/host/idle-turns.js        the turns Agent Tower starts on its own in an OpenCode conversation a page here shows:
 *                                 its wake-ups (src/host/wakeups.js) and the notices that a command it left detached
 *                                 ended (src/host/detached-ends.js)
 *   src/host/detached.js          commands a conversation started that left OpenCode and are still running (Linux)
 *   src/host/agent-map.js         the chat tab's agent map: what a conversation started that still runs
 *   src/host/agent-stop.js        the agent map's Stop button for those processes (Linux)
 *   src/host/codex-map.js         what a Codex conversation adds to its agent map: its goal, its wake-up, and the work
 *                                 Codex stops itself
 *   src/host/messages.js          whether a conversation open here made the request to message another one
 *   src/host/unsent.js            messages a window kept when it closed, sent once the conversation opens again
 *   src/host/codex-settings.js    the settings the Codex engine reads, wake-ups and detached-command notices among them
 *   src/host/claude-settings.js   the settings the Claude Code engine reads: its notices about the work left running,
 *                                 the permission mode new conversations start in, Bypass permissions, and Thinking
 *   src/host/sign-in.js           Sign In to an Agent, in a terminal with the channel's program
 *
 * AGENT_TOWER_CHAT_TEST_BACKEND, an absolute path to a module shaped like src/opencode/index.js, stands in for OpenCode in
 * the window tests; AGENT_TOWER_CHAT_TEST_CONTROL makes activate() return a few internals for them.
 */
const vscode = require('vscode');
const os = require('os');
const path = require('path');
const brand = require('./src/brand');
const paths = require('./src/paths');
const { createLocks, windowToken } = require('./src/host/locks');
const { createSessionManager, historyFrom } = require('./src/host/session-manager');
const { newFolder } = require('./src/host/new-folder');
const newSettings = require('./src/host/new-settings');
const startChoice = require('../src/engines/start-choice');
const { createUnsent } = require('./src/host/unsent');
const { placeChat, lockChatGroup: lockGroupOf, primaryColumn, chatColumn } = require('./src/host/chat-group');
const { createPageKeys } = require('./src/host/page-keys');
const { createBackend } = require('./src/host/backend');
const background = require('./src/host/background');
const longDialog = require('../src/long-dialog');
const { createChannels } = require('../src/engines/channels');
const { overOfficialEnv } = require('./src/host/official-env');
const { engineOfModel } = require('../src/engines/index');
const claudeLaunch = require('../src/engines/claude/launch');
const { folderTest } = require('../src/folders');
const { codexSettings, onDidChangeSettings: onDidChangeCodexSettings } = require('./src/host/codex-settings');
const { codexContextMeter } = require('./src/host/codex-settings-panel');
const { createPromptRecall, foldClosingPrompts, KEYS: PROMPT_KEYS } = require('./src/host/prompt-recall');
/* What a closing window writes to its global state, kept in files for the next window (src/host/closing-writes.js). */
const closingWrites = require('./src/host/closing-writes');
const engineRegistry = require('../src/engines/registry');
/* The agents whose typed messages Up goes through (src/host/prompt-recall.js keeps a list for each). */
const PROMPT_KINDS = Object.freeze(Object.keys(PROMPT_KEYS));
const { claudeSettings, onDidChangeSettings: onDidChangeClaudeSettings, noteChoice: noteClaudeChoice, MEMO: CLAUDE_MEMO } = require('./src/host/claude-settings');
const { createSignIn } = require('./src/host/sign-in');
const { createClaudeTerminal } = require('./src/host/claude-terminal');
const { createOpenCodeTerminal, COMMAND: OPENCODE_TERMINAL } = require('./src/host/opencode-terminal');
const { createCodexTerminal, COMMAND: CODEX_TERMINAL } = require('./src/host/codex-terminal');
const { createModels, visibleModels, KEPT_KEY: OPENCODE_KEPT } = require('./src/host/models');
const { START_KEY: TOKEN_MODE_START } = require('../src/token-choice');
const { openCodeWanted, noteOpenCodeWanted } = require('./src/host/opencode-wanted');
const { withModelChoice, hadTurn, allowExtras } = require('./src/host/model-choice');
const { gateTurns, createTrustReload, createTrustWait } = require('./src/host/codex-turn-gate');
const { createProviderConfig } = require('./src/host/provider-config');
const { historyFor, hasMessages, keepEarlier } = require('./src/host/history');
const { createResets } = require('./src/host/reset-history');
const { ChatEditorProvider, tabTitle } = require('./src/host/chat-editor');
const { createHeldPage } = require('./src/host/held-page');
const chatSidebar = require('./src/host/chat-sidebar');
const homeStarts = require('./src/host/home-starts');
const historyList = require('./src/host/history-list');
const { createInterrupted } = require('./src/host/interrupted');
const { logoFiles, tabIconSets, missingIconSets, stewardOf } = require('./src/host/logo');
const { programRunsOf, tabStateOf } = require('./src/host/program-runs');
const marks = require('../src/title-marks');
const envelope = require('../src/envelope');
const ap = require('./src/host/agenttower-source');
/* The scheduled tasks that send their prompt to a chat page's conversation, as the core has them (core.scheduledTasks). */
const scheduledPage = require('./src/host/scheduled-page');
const officialTabs = require('./src/host/official-tabs');
/* How long after the start the offer to move Claude Code's and Codex's open tabs waits, so that the window's tabs and
   Agent Tower's conversation list are in; and how many half seconds opening one waits for the list to know it. */
const OFFICIAL_TABS_MS = 4000;
const OFFICIAL_TABS_KNOWN_TRIES = 40;
/* How long the move waits on Windows for the table that gives the parents of Claude Code's panel processes. */
const OFFICIAL_TABS_PARENTS_MS = 12000;
const ownId = require('./src/host/source-id');
const nodeLauncher = require('../src/node-launcher');
const temporary = require('./src/host/temporary');
const { createWorkPlan } = require('./src/host/work-plan');
const { createEngineRestart } = require('./src/host/engine-restart');
const { createClaudeWorkPlan } = require('./src/host/claude-work-plan');
const { createAntigravityWorkPlan } = require('./src/host/antigravity-work-plan');
const { takePlusSettings } = require('./src/host/plus-settings');
const { takeRenamedSettings } = require('./src/host/renamed-settings');
const { createCodexWorkPlan, KEYS: CODEX_PLAN_KEYS } = require('./src/host/codex-work-plan');
const newEnginePick = require('./src/host/new-engine');
/* The session list's source of an engine's conversations: that of an agent these pages register a source of its own for
   (src/engines/registry.js ownSource), else this module's own (ap.ID), which lists the conversations these pages run
   that have none (OpenCode's, Antigravity's). */
const agentSourceOf = (engine) => { const d = engineRegistry.byId(engine); return d && d.ownSource ? d.sourceIds[0] : ap.ID; };
const { createPreferredLocation } = require('./src/host/preferred-location');
const { create: createReplyStreamingItem } = require('./src/host/reply-streaming-item');
const { createFileSearch, clearOnFileChanges } = require('./src/host/file-search');
const { blurTarget } = require('./src/host/blur-target');
const { urisOf, cellDraft, testFixDraft, mergeDraft, codexLines } = require('./src/host/editor-entries');
const editorAttachments = require('./src/host/editor-attachments');
const chatFonts = require('./src/ui/chat-fonts');
const { DOCS_URL, instructionsFile, openInstructions: openInstructionsFile } = require('./src/host/page-entries');
const agentWords = require('./src/host/agent-words');
const { copyPick, copiedLine, exportPath } = require('./src/host/transcript');
/* The chat page's pure part, for /export's Markdown (P.conversationMarkdown). */
const PAGE = require('./media/chat.js');
const { createSelectionTracker } = require('./src/host/selection');
const { createIdeContext } = require('./src/host/ide-context');
const { createPlanBar } = require('./src/host/plan-bar');
const { createPlanAsks, dotOf } = require('./src/host/plan-asks');
const { createWindowStates } = require('./src/host/window-states');
const { createReplyFiles } = require('./src/host/reply-file');
const { createModelFiles } = require('./src/host/model-file');
const { createSetModel, languageOf } = require('./src/host/set-model');
const { createStewards } = require('./src/host/steward');
const { createSupervisorMarks } = require('./src/host/supervisor-marks');
const { createUnwatched } = require('./src/host/unwatched');
const unreading = require('./src/host/unread-marks');
const { createUnseenRecord } = require('./src/host/unseen-record');
const { createViewRecord } = require('./src/host/view-record');
const { createBookmarkStore } = require('./src/host/bookmark-store');
const { createRetitles } = require('./src/host/retitle');
const { createMessageChecks } = require('./src/host/messages');
const { createSuperviseChecks } = require('./src/host/supervise');
const { createTitleRecords, cleanTitle } = require('./src/host/title-record');
const workplan = require('./src/workplan');
const rewinding = require('./src/host/rewind');
const { loadImage } = require('./src/host/reply-images');
const { createConversationLinks } = require('./src/host/conversation-links');
const hookSettings = require('./src/shared/hook-settings');
const tokenMode = require('../src/token-mode');
const { createTrustGate } = require('./src/host/trust-gate');
const { createOpenCodeDownload, BUTTON: DOWNLOAD_BUTTON } = require('./src/host/opencode-download');
const { stepOf } = require('./src/host/agent-install');
/* Install an Agent (src/host/agent-install.js), which the pages, the lists' rows and the terminals' notices run too. */
const { INSTALL_COMMAND: INSTALL_AGENT } = require('./src/host/agent-terminal');
const { createProviderLogin, loginOutcome } = require('./src/host/provider-login');
const noticeTime = require('../src/notice-time');
/* src/opencode/ is loaded only once OpenCode is needed (Restricted Mode loads none of it). */
const loginLaunch = (o) => require('./src/opencode/login').loginLaunch(o);
const mentions = require('./src/host/mentions');
const archiving = require('./src/host/archive-here');
const goals = require('./src/host/goal-set');
const { createCodexComposer, NUDGE_OFF_KEY } = require('./src/host/codex-composer');
const recentModelsHost = require('./src/host/recent-models');
const { createRecentPicks, settleRecentPicks, openCodeEffortOf, lastOpenCodeModel, keepOpenCodePick } = recentModelsHost;
const { createCodexCmds, droppedNote, enterBehavior } = require('./src/host/codex-cmds');
const codexUndo = require('./src/host/codex-undo');
const { createCodexCommands } = require('./src/host/codex-commands');
const infoBoxRows = require('./src/host/info-rows');
const { registerFixActions, COMMAND: FIX_COMMAND } = require('./src/host/fix-actions');
const autoEditing = require('./src/host/auto-edit');
const detaching = require('./src/host/detached');
const { createIdleTurns } = require('./src/host/idle-turns');
const { createWakeups } = require('./src/host/wakeups');
const { createDetachedEnds, claimer: claimEnd, TOLD_DIR: OPENCODE_TOLD_DIR } = require('./src/host/detached-ends');
const agentStop = require('./src/host/agent-stop');
const fs = require('fs');
const childProcess = require('child_process');
const { createSessionIndex } = require('./src/opencode/session-index');
const { createElsewhere } = require('./src/opencode/elsewhere');
const { createOutside } = require('./src/opencode/outside');
const { createSessionSource } = require('./src/host/session-source');
const { createGitInfo } = require('./src/host/git-info');
const { worktreeIn, sameFolder } = require('./src/host/worktree-in');
const { createTabRecord } = require('./src/host/tab-record');
const { recentRows } = require('./src/host/recent-rows');
const { createRestoredNames } = require('./src/host/restored-names');
const windowEntries = require('./src/shared/window-entries');
const windowSessions = require('./src/host/window-sessions');
const { ownDomain, machineName } = require('./src/claude-workplan/pythons');
const { writeAtomic } = require('../src/files');
const { keepClosedDraft, createDraftRecord, followDrafts } = require('./src/host/kept-drafts');
const { findBarTab } = require('./src/host/find-bar-tab');
const { openWalkthrough } = require('./src/host/walkthrough');
/* What an OpenCode or Codex page's Open in Terminal row says as the pointer rests on it: what it opens, and that it is
   not this conversation. A Codex page calls its conversation a chat, as Codex's does. */
const TERMINAL_HOVER = Object.freeze({
  opencode: 'Start a new opencode session in a terminal. This conversation stays here',
  codex: 'Start a new Codex session in a terminal. This chat stays here',
});
/* VS Code's commands that put the focus in the editor group of each column. */
const GROUP_FOCUS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'].map((n) => `workbench.action.focus${n}EditorGroup`);
/* Display names of OpenCode's provider ids, for the Account & usage section. */
const PROVIDER_NAMES = Object.freeze({ 'amazon-bedrock': 'Amazon Bedrock', anthropic: 'Anthropic', openai: 'OpenAI', opencode: 'OpenCode', google: 'Google', antigravity: 'Antigravity',
  openrouter: 'OpenRouter', 'github-copilot': 'GitHub Copilot', xai: 'xAI', mistral: 'Mistral', deepseek: 'DeepSeek' });
/* The chat pages' commands: the trust gate stands in for them until the workspace is trusted. */
const COMMANDS = require('../package.json').contributes.commands.map((c) => c.command).filter((c) => c.startsWith(`${brand.prefix}.`));

const CONTEXT_AGENT_TOWER = `${brand.prefix}.agentTower`;
/* package.json shows the Rename entries when this is true: the OpenCode found can rename conversations (2.x). */
const CONTEXT_RENAME = `${brand.prefix}.canRename`;
const ZONE_KEY = `${brand.prefix}.timeZone`;
const CONTEXT_FORK = `${brand.prefix}.canFork`;
/* The paths of the chat tabs' URIs whose conversation can be renamed, and of those of Codex conversations, for a tab's
   right-click menu (`resourcePath in …`); and whether the chat tab in front is a Codex conversation's, for the page's.
   A Codex conversation has Mark as Unread and then Rename at the foot of those menus. */
const CONTEXT_RENAME_TABS = `${brand.prefix}.renamableTabs`;
const CONTEXT_CODEX_TABS = `${brand.prefix}.codexTabs`;
const CONTEXT_CODEX_FRONT = `${brand.prefix}.codexInFront`;
/* True while the chat tab in front has a page that opens its own Find in session bar (src/host/find-bar-tab.js): Ctrl+F
   (Cmd+F on macOS) with the keyboard outside that page, as on the tab's title, then opens the bar through Find in
   Conversation in place of VS Code's find box (package.json keybindings). */
const CONTEXT_FIND_BAR = `${brand.prefix}.findBarTabInFront`;
/* True while the chat page the editor's commands add to (the one used last) is a Codex conversation's: the editor's and
   a file tab's right-click menus then have Codex's own Add to Codex Chat and Add File to Codex Chat, which the Claude
   Code panel has no counterpart of (package.json menus). */
const CONTEXT_CODEX_ADDS = `${brand.prefix}.codexChatLast`;
/* True while the Claude Code panel was in front after this extension's chat tab, so that Cmd+Esc and Alt+K in an
   editor go to that panel and not here (package.json keybindings). */
const CONTEXT_OTHER_CHAT = `${brand.prefix}.otherChatLast`;
const OTHER_CHAT = /claudeVSCodePanel/;
/* Whether the chat pages chime. The footer's button sets it, and it stays on until muted. */
const SOUND_KEY = `${brand.prefix}.sound`;
/* The agent New Conversation starts now (newEngine), for the editor title bar's buttons. */
const NEW_ENGINE = `${brand.prefix}.newEngine`;
/* Settings of agentTower.chat that each turn a part of the chat page off, or its scroll to the end on sending; the page is
   told their names (chat-panel.js postView). */
const PAGE_PARTS = Object.freeze(['timestamps', 'turnFigures', 'replyDuration', 'conversationNavigation', 'userMessageEdge', 'infoButton',
  'lowContextOutline', 'chimeButton', 'contextMeter', 'contextShare', 'cost', 'modelName', 'subAgentTags', 'focusViewButton', 'viewFilter', 'detachedCommands', 'backgroundSessions', 'scrollToBottomOnSend']);
/* The window entry's pageAt is rounded down to this. */
const PAGE_AT_STEP_MS = 30000;
/* The newest conversations a reply can link to on OpenCode 2, as many as listSessions() gives by default. */
const LINK_ROWS = 200;
/* When the messages closed windows kept go after the start: the tab in front builds its page at once and takes its own. */
const UNSENT_AFTER_MS = 3000;
/* How long, and how many of its events, a conversation opened in the window with no page keeps for the page that takes
   it up. */
const UNSHOWN_KEEP_MS = 12 * 60 * 60 * 1000;
const UNSHOWN_KEEP_MAX = 50000;
/* The name of this window in the locks it takes (src/host/locks.js windowToken). */
const WINDOW_KEY = `${brand.prefix}.window`;
/* The window session (vscode.env.sessionId) the extension host before this one ran in: the same one after the extension
   host started again while the window stayed, another after a reload. */
const SESSION_KEY = `${brand.prefix}.windowSession`;
const REWIND = 'Rewind';
const TAKE_OVER = 'Take over here';
const TAKE_ANYWAY = 'Take over anyway';
const BUSY_TEXT = 'This conversation is open in another VS Code window, which may have lost its connection. '
  + 'Take it over to continue here. The other window stops any running turn and closes the conversation.';
/* In the conversation host the other window only closes its tab (locks.onTakeover below), and a turn goes on here. */
const BUSY_TEXT_HOST = 'This conversation is open in another VS Code window, which may have lost its connection. '
  + 'Take it over to continue here. The other window closes its tab, and a running turn goes on.';
const FORCE_TEXT = 'The other window did not release the conversation within 10 seconds. Take it over anyway? '
  + 'If that window is still running, both windows may change the conversation at the same time.';
let running = null;
/* Conversations whose tabs are closing for a takeover. The user did not close them, so Recently closed leaves them
   out. */
const quietClose = new Set();

/* Started by Agent Tower's activation, with `core` its agentTower interface (src/host.js). */
function activate(context, { core = null } = {}) {
  const channel = vscode.window.createOutputChannel(`${brand.displayName} Chat`, { log: true });
  /* An agent's program not found is said whole once, then in a short line (src/host/install-said.js). */
  const installSaid = require('./src/host/install-said').createInstallSaid();
  const log = (line) => channel.info(installSaid(String(line)));
  context.subscriptions.push(channel);
  const gate = createTrustGate({ vscode, viewType: ap.VIEW_TYPE, views: chatSidebar.VIEWS, commands: COMMANDS, log });
  context.subscriptions.push(gate);
  /* Where VS Code has no secondary side bar, the sidebar's view is in an activity bar container of its own. */
  if (!chatSidebar.hasSecondary(vscode.version, vscode.env && vscode.env.appName)) Promise.resolve(vscode.commands.executeCommand('setContext', chatSidebar.NO_SECONDARY, true)).catch(() => {});
  /* The window tests' handle; its other members come with start(). */
  const api = process.env.AGENT_TOWER_CHAT_TEST_CONTROL ? { test: { restricted: () => !gate.started, waitingTabs: () => gate.waiting() } } : undefined;
  gate.whenTrusted(() => {
    const test = start(context, log, gate, channel, core);
    if (api && test) Object.assign(api.test, test);
  });
  return api;
}

function start(context, log, gate, channel, core) {
  const subs = context.subscriptions;

  /* Before the source registers and OpenCode starts: readers in other processes learn the source id from the file. */
  log(`source id ${ownId.decide({ log })}`);

  /* The launcher the work plan plugin's scripts run through, pointed at the Node running this window
     (src/node-launcher.js): hooks, MCP servers and the model's commands name it rather than a Node whose folder changes
     with each VS Code update. */
  try { log(`node launcher ${nodeLauncher.write()}`); } catch (e) { log(`writing the node launcher failed: ${(e && e.message) || e}`); }

  /* Edited files are saved before a message goes and before a request is allowed (agentTower.chat.autosave):
     OpenCode reads and writes the files on disk, not what the editor holds. */
  const saveEdited = () => {
    if (vscode.workspace.getConfiguration(brand.prefix).get('autosave') === false) return Promise.resolve();
    return Promise.resolve().then(() => vscode.workspace.saveAll(false)).catch((e) => log(`saving edited files failed: ${(e && e.message) || e}`));
  };

  const folder = () => {
    const f = vscode.workspace.workspaceFolders;
    return f && f.length && f[0].uri.scheme === 'file' ? f[0].uri.fsPath : os.homedir();
  };
  /* What this window told the user, for the window tests. */
  const told = [];
  const tell = (text) => {
    told.push(String(text));
    if (told.length > 50) told.shift();
    Promise.resolve(noticeTime.info(vscode, text)).catch(() => {});
  };
  /* The same as a warning. */
  const warn = (text) => {
    told.push(String(text));
    if (told.length > 50) told.shift();
    Promise.resolve(noticeTime.warning(vscode, text)).catch(() => {});
  };
  /* The same with buttons; resolves with the one chosen, or undefined. */
  const ask = (text, ...buttons) => {
    told.push(String(text));
    if (told.length > 50) told.shift();
    return Promise.resolve(noticeTime.info(vscode, text, ...buttons)).catch(() => undefined);
  };
  /* OpenCode's own errors (not installed, not found where the settings say) already say what to do. One of a request
     that no background process took (none runs, the connection was refused or lost, it did not answer) is said as the
     background process's notices say it, without the paths its error names; the log keeps those. */
  const fail = (what, e) => {
    const own = e && (e.name === 'OpenCodeError' || e.code === 'notFound' || e.code === 'configuredNotFound');
    const away = own ? '' : background.unreachedNotice(e);
    const text = own ? e.message : `${what}: ${(e && e.message) || e}`;
    log(text);
    Promise.resolve(noticeTime.error(vscode, away || text)).catch(() => {});
  };
  /* The models and efforts used last that Agent Tower keeps for new conversations (src/engines/start-choice.js), which
     this window's router reads and its pages' picks write (keepStartPick). */
  const startKept = startChoice.createKept({ log });
  /* The settings of `engine`'s new conversations here (new-settings.js): { newModel, newEffort }, '' for the last one
     used. */
  const newOf = (engine) => newSettings.newSettings(vscode, engine);
  /* A model or effort the user picked on a chat page of `engine`, as the last one used, where Agent Tower keeps it
     (src/engines/start-choice.js KEPT: Codex's efforts, OpenCode's and Antigravity's models and efforts): the effort
     with the model it was picked for, each part only while its setting is empty. Claude Code's and Codex's own files
     keep the rest, which their engines write. A supervisor's change goes through no chat page. `fixed` is newOf(engine)
     as the pick was made, for one kept a moment after; without it, the settings now. */
  const keepStartPick = (engine, { model = '', effort = '', fixed = null } = {}) => {
    if (!startChoice.KEPT[engine] || !model) return;
    const set = fixed && typeof fixed === 'object' ? fixed : newOf(engine);
    try { startKept.keep(engine, { model, effort: set.newEffort ? '' : effort, asLast: !set.newModel }); } catch (_) { /* not kept */ }
  };
  /* An OpenCode page's pick, kept in Recent models (src/host/recent-models.js) once nothing else has been picked for a
     moment, is the last one used too, as the settings of new conversations were when it was picked. */
  recentModelsHost.keepPicksIn((pick) => keepStartPick('opencode', { model: pick.model, effort: pick.effort, fixed: pick.context }), () => newOf('opencode'));
  /* The picks a window kept as it closed, which its global state no longer took then. */
  recentModelsHost.foldClosingPicks(context.globalState, closingWrites.dirOf('opencode-picks')).catch((e) => log(`recent models: ${(e && e.message) || e}`));
  /* The OpenCode model picked last before Agent Tower kept it there: the first of Recent models, with its efforts. */
  if (!startKept.read('opencode').model) {
    const was = lastOpenCodeModel(context.globalState);
    if (was) keepStartPick('opencode', { model: was, effort: openCodeEffortOf(context.globalState, was) });
  }
  /* The model menu's Set as default for new conversations on `chat`'s page of `conv`: the model it runs and its effort
     become the settings of its agent's new conversations (new-settings.js setNew: where each has a value, else the
     user's settings), '' for an effort the model does not offer; the page says so in a grey line. */
  async function setNewDefault(conv, chat) {
    const engine = conv && conv.engine ? conv.engine : '';
    if (!startChoice.SETTINGS[engine]) return;
    let model = '';
    try { model = typeof conv.getModel === 'function' ? String(conv.getModel() || '') : ''; } catch (_) { model = ''; }
    let effort = '';
    try { const o = (typeof conv.options === 'function' ? conv.options() || [] : []).find((x) => x && x.id === 'effort'); effort = o ? String(o.value || '') : ''; } catch (_) { effort = ''; }
    const value = startChoice.valueOf(engine, model);
    if (!value) throw new Error('This conversation has no model to set for new conversations yet.');
    await newSettings.setNew(vscode, engine, { model: value, effort });
    chat.noteLine(`New ${engineRegistry.labelOf(engine) || engine} conversations start on ${value}${effort ? `, effort ${effort}` : ''} (${newSettings.full(engine, 'model')}${effort ? ` and ${newSettings.keyOf(engine, 'effort')}` : ''}).`);
  }
  /* A page's pick of `conv`: the model it now runs with the effort it now has, or an effort for its model. */
  const pagePicked = (conv, { model, effort } = {}) => {
    const engine = conv && conv.engine ? conv.engine : '';
    if (engine === 'opencode' || !startChoice.KEPT[engine]) return;
    let now = '';
    try { const o = (typeof conv.options === 'function' ? conv.options() || [] : []).find((x) => x && x.id === 'effort'); now = o ? String(o.value || '') : ''; } catch (_) { now = ''; }
    let running = '';
    try { running = typeof conv.getModel === 'function' ? String(conv.getModel() || '') : ''; } catch (_) { running = ''; }
    keepStartPick(engine, { model: model || running, effort: effort !== undefined ? effort : now });
  };

  /* Copies the plugin and its scripts where OpenCode loads them, before anything can start OpenCode. */
  const plan = createWorkPlan({ vscode, extensionPath: context.extensionPath, storage: context.globalStorageUri.fsPath, memo: context.workspaceState, tell, log });
  subs.push(plan);
  plan.start().catch((e) => log(`work plan: ${(e && e.message) || e}`));

  let backend = null;
  let pathRead = null;
  const settings = createProviderConfig({ vscode, secrets: context.secrets, restart: (o) => {
    const r = backend.restart(plan.launch(o));
    /* Another OpenCode named in the settings: the list and Account & usage say at once whether it can be read from. */
    if (pathRead !== null && o.binaryPath !== pathRead) sessionListChanged();
    pathRead = o.binaryPath;
    return r;
  }, log });
  pathRead = settings.options().binaryPath;
  subs.push(settings);
  /* After a download the backend finds OpenCode on its next start; refound() then reads again what this window could
     not learn without it: whether Rename works, the version and the list. */
  const fetcher = createOpenCodeDownload({ vscode, ask, tell, log, done: (r) => refound(r) });
  /* Many who use these pages never use OpenCode. So OpenCode is offered for download only once a conversation started
     or opened here is OpenCode's, never because a list read in the background found no OpenCode. The session list
     says it is missing then too, and also where OpenCode is wanted (src/host/opencode-wanted.js): it is the agent of
     new conversations or of the model setting, or a window of this machine started or opened one of its conversations
     before. */
  let openCodeUsed = false;
  const wantedOpenCode = () => openCodeWanted({ config: vscode.workspace.getConfiguration(brand.prefix), memo: context.globalState });
  /* The same for Codex: the session list says its program is missing (engine-source.js) once a conversation started or
     opened here is Codex's. */
  let codexUsed = false;
  const codexUsedChanged = new vscode.EventEmitter();
  /* Fires once an agent was installed from here, for the rows over the lists to look for its program again. */
  const programsMoved = new vscode.EventEmitter();
  subs.push(programsMoved);
  /* Whether the work plan runs in Codex here, and its change (set where the Codex work plan is made, below). */
  let codexPlanOn = () => true;
  const codexPlanOnChanged = new vscode.EventEmitter();
  subs.push(codexUsedChanged);
  /* Before a Codex conversation starts or opens here: Codex counts as used, and no work plan question is asked then.
     Its messages, the window's and those sent from its page, each start a turn (src/host/codex-turn-gate.js) that waits
     for the window's first pass to list the work plan hooks, has the Codex pages ask to trust the hooks still waiting
     for it, without waiting for the answer, and waits until a trust the user gave just before has reached Codex
     (`turn`, set where codexPlan is made, below). While a message waits for the first pass, its conversation's page
     says so (`codexTrustWait`). */
  const codexReady = { turn: async () => {} };
  const codexTrustWait = createTrustWait();
  const beforeCodex = () => { usedEngine('codex'); };
  /* The engine the router gave conversation `id` to (its ownerOf()), '' when it cannot say. */
  const askedEngine = async (id) => { try { return String((await backend.ownerOf(id)) || ''); } catch (_) { return ''; } };
  /* The same for Antigravity: its row above the list says agy is missing once a conversation started or opened here
     is Antigravity's, or Antigravity is the agent of new conversations. */
  let antigravityUsed = false;
  const usedEngine = (engine, e) => {
    if (engine === 'codex' && !codexUsed) { codexUsed = true; codexUsedChanged.fire(); }
    if (engine === 'antigravity' && !antigravityUsed) { antigravityUsed = true; codexUsedChanged.fire(); }
    if (engine !== 'opencode') return;
    if (!openCodeUsed) { openCodeUsed = true; noteOpenCodeWanted(context.globalState); if (sessionListChanged) sessionListChanged(); }
    if (e && e.code === 'notFound') fetcher.offer(e);
  };
  /* Each engine's EngineContext (src/engines/contract.js). */
  const engineContext = (id) => {
    const label = engineRegistry.labelOf(id);
    const own = createChannels({ vscode, section: brand.prefix, engine: { id, label }, log });
    /* Claude Code's channels start with the variables set for it in its official extension (src/host/official-env.js). */
    const ch = id === 'claude' ? overOfficialEnv(vscode, own) : own;
    /* dataDir is the engine's folder for the whole machine, the same one the conversation host gives it (src/engines/data-dir.js). */
    return { log: (line) => log(`${label}: ${line}`), channels: ch.channels, onDidChangeChannels: ch.onDidChangeChannels,
      storageDir: path.join(context.globalStorageUri.fsPath, id), dataDir: require('../src/engines/data-dir').dataDirOf(id), env: process.env };
  };
  /* agentTower.chat.runInBackground, read once: the engines run in the conversation host (src/agent-host/), and a
     conversation goes on when this window reloads or closes. Changing it takes effect at the next reload. */
  const inHost = vscode.workspace.getConfiguration(brand.prefix).get('runInBackground', true) !== false;
  if (inHost) log('conversations run in the background conversation host');
  /* agentTower.chat.resumeInterruptedTurns, for the conversation host, which reads it as it tells a conversation that an
     update or a restart of the machine cut off its turn (src/agent-host/resume-notice.js): written as the window starts
     and as the setting changes, so that a host that starts with no window goes by it too. */
  const RESUME_KEY = `${brand.prefix}.resumeInterruptedTurns`;
  const writeResume = () => {
    const resume = require('../src/agent-host/resume-notice');
    if (!resume.writeSetting(require('../src/agent-host/dirs').home(), vscode.workspace.getConfiguration(brand.prefix).get('resumeInterruptedTurns', true) !== false)) {
      log(`${RESUME_KEY}: the file the background process reads it from could not be written`);
    }
  };
  writeResume();
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(RESUME_KEY)) writeResume(); }));
  /* With the setting off, a conversation the conversation host still has open, as one it ran while the setting was on,
     is let go of there before it opens here (src/host/host-let-go.js). */
  const hostLetGo = inHost ? null : require('./src/host/host-let-go').createHostLetGo({ log });
  /* The conversations the conversation host has open, read from its state file (src/agent-host/alive.js): one whose tab
     closed while its agent goes on counts as open, and its engine is known from there when this window has not listed
     it. Nothing while the conversations run in this window. */
  let aliveReader = null;
  const hostAlive = () => {
    if (!inHost) return null;
    if (!aliveReader) aliveReader = require('../src/agent-host/alive').createAlive({ instancesDir: require('../src/agent-host/dirs').dirs().instances });
    return aliveReader;
  };
  const hostEngine = (id) => { try { const a = hostAlive(); return a ? a.engineOf(id) : ''; } catch (_) { return ''; } };
  /* What the conversation host says each of `engine`'s conversations does, from its state file (src/host/host-states.js),
     for the session list's rows that no page of this window runs. Read whether this window runs its conversations there
     or not: with the setting off the host still runs the ones it had until it lets go of them (hostLetGo), a tab of
     this window waiting for that meanwhile, and their rows show what they do there as they did before the reload. */
  const hostStates = (engine) => require('./src/host/host-states').hostConversations({ engine,
    instancesDir: require('../src/agent-host/dirs').dirs().instances, readStates: require('../src/agent-host/state').readStates });
  /* Whether the host has conversation `id` open with no window attached to it: no VS Code window shows it, and a
     message, a model change or a rename reaches it once this window opens it with no page (openUnshown below). */
  /* The conversations of `engine` the host has open with no window attached. */
  const hostUnshownOf = (engine) => { try { const a = hostAlive(); return a ? a.list().filter((x) => x.engine === engine && x.attached === 0) : []; } catch (_) { return []; } };
  const hostUnshown = (id) => {
    try { const a = hostAlive(); const r = a ? a.list().find((x) => x.sessionId === id) : null; return !!r && r.attached === 0; } catch (_) { return false; }
  };
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (!e.affectsConfiguration(`${brand.prefix}.runInBackground`)) return;
    ask('Reload the window to change where conversations run.', 'Reload Window')
      .then((pick) => { if (pick === 'Reload Window') vscode.commands.executeCommand('workbench.action.reloadWindow'); });
  }));
  /* The fields of an engine's context beyond engineContext()'s: OpenCode's launch options, and the engines' own settings
     objects (src/engines/registry.js ownSettings) with the event of their change. OpenCode's says only whether the
     conversation host tells a conversation no window shows that a command it left detached ended
     (src/agent-host/opencode-ends.js), as this window's pages tell those they show (ocEnds below). */
  const OPENCODE_ENDS = `${brand.prefix}.opencode.detachedEndNotices`;
  const OWN_CONTEXT = {
    opencode: () => ({ opencode: () => ({ ...plan.launch(settings.handOut()), root: paths.root(), log }),
      opencodeSettings: () => ({ detachedEndNotices: vscode.workspace.isTrusted !== false && tokenMode.effective(vscode, OPENCODE_ENDS) !== false,
        ...newSettings.newSettings(vscode, 'opencode') }),
      onDidChangeSettings: (fn) => {
        const subs = [vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(tokenMode.SETTING) || e.affectsConfiguration(OPENCODE_ENDS) || newSettings.affects(e, 'opencode')) fn(); })];
        if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => fn()));
        return { dispose: () => { for (const x of subs) x.dispose(); } };
      } }),
    /* `watchFolder`, for the engine that runs in this window: VS Code's file watcher on macOS and Windows, which keeps a
       recursive watch as one stream (src/engines/claude/transcript-watch.js). On Linux the engine's own watch of each
       project folder stays, as VS Code's would watch every folder below them and does not say when it cannot. */
    claude: () => ({ claudeSettings: () => claudeSettings(vscode, context.globalState), onDidChangeSettings: (fn) => onDidChangeClaudeSettings(vscode, fn),
      ...(process.platform === 'linux' ? {} : { watchFolder: (dir, on) => require('../src/engines/claude/transcript-watch').vscodeWatch(vscode, dir, on) }) }),
    codex: () => ({ codexSettings: () => codexSettings(vscode, { zone: () => timeZone }), onDidChangeSettings: (fn) => onDidChangeCodexSettings(vscode, fn) }),
    /* Antigravity's: only the model and effort of its new conversations (new-settings.js), which the router reads. */
    antigravity: () => ({ antigravitySettings: () => newSettings.newSettings(vscode, 'antigravity'),
      onDidChangeSettings: (fn) => vscode.workspace.onDidChangeConfiguration((e) => { if (newSettings.affects(e, 'antigravity')) fn(); }) }),
  };
  backend = createBackend({
    host: inHost,
    options: () => ({
      log,
      kept: startKept,
      /* When this window lets go of a conversation in the conversation host (its tab closed) before messages sent to it
         have reached the host, they are kept with the messages a closed window kept (src/host/unsent.js), and its next
         page sends them again. Read when the backend is first used, after `unsent` below is made. */
      keepUnsent: (id, items) => unsent.keep(id, items),
      /* The window's first folder, for which the host keeps the settings below (src/agent-host/engines-config.js). */
      folder: () => { const f = (vscode.workspace.workspaceFolders || [])[0]; return f && f.uri && f.uri.scheme === 'file' ? f.uri.fsPath : ''; },
      onDidChangeFolders: (fn) => vscode.workspace.onDidChangeWorkspaceFolders(() => fn()),
      /* Settles once the stored Bedrock API key has been read, which the window's configure waits for, so that the
         OpenCode options it gives the host have it (src/agent-host/remote.js READY_WAIT_MS). */
      ready: settings.ready,
      /* The engines package.json declares (src/engines/registry.js settingsDeclared), each with its context and the
         fields of its own (OWN_CONTEXT). */
      engines: Object.fromEntries(engineRegistry.ENGINE_IDS.filter((id) => engineRegistry.byId(id).settingsDeclared).map((id) => [id, { ...engineContext(id), ...(OWN_CONTEXT[id] ? OWN_CONTEXT[id]() : {}) }])),
    }),
  });
  /* Whether the user trusts this window's folders, for the scheduled tasks that run there while no window is open
     (src/agent-host/trust-recorder.js); nothing is written while scheduled tasks are off. */
  subs.push(require('../src/agent-host/trust-recorder').createTrustRecorder({ vscode, setting: `${brand.prefix}.scheduledTasks`, log,
    stamp: () => require('../src/schedules/format').writerStamp() }));
  /* A change of agentTower.chat.codex.contextWindow applies to the Codex conversations started or opened afterwards: an
     open one keeps the window Codex loaded it with until Codex loads it again (src/engines/codex/context-window.js).
     One notice for each change, after the typing stops, and only when an open conversation keeps another window. */
  let windowTold = null;
  subs.push({ dispose: () => { if (windowTold) clearTimeout(windowTold); } });
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (!e.affectsConfiguration(`${brand.prefix}.codex.contextWindow`)) return;
    if (windowTold) clearTimeout(windowTold);
    windowTold = setTimeout(() => {
      windowTold = null;
      const codex = backend.engine('codex');
      if (!codex || typeof codex.contextWindowsKept !== 'function') return;
      Promise.resolve(codex.contextWindowsKept(codexSettings(vscode).contextWindow || {})).then((kept) => {
        const list = Array.isArray(kept) ? kept : [];
        if (!list.length) return;
        const one = list.length === 1, it = one ? 'it' : 'they', them = one ? 'it' : 'them';
        const named = list.slice(0, 3).map((k) => `"${String((k && k.title) || 'New conversation').slice(0, 60)}"`);
        const names = list.length > 3 ? `${named.join(', ')} and ${list.length - 3} more` : named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}` : named[0];
        tell(`${names} ${one ? 'keeps' : 'keep'} the context window Codex loaded ${them} with; the new one applies once ${it} ${one ? 'is' : 'are'} opened again${inHost ? ` after the background conversation host has closed ${them}` : ''}.`);
      }, (err) => log(`the Codex conversations that keep their context window: ${(err && err.message) || err}`));
    }, 1200);
  }));
  /* Show Status asks this backend's engines for their own lines (src/host.js, src/engine-status.js), and has this
     window's lines of the Codex work plan after them. */
  if (core && typeof core.offerStatus === 'function') {
    try {
      subs.push(core.offerStatus({ engine: (id) => backend.statusEngine(id), started: () => backend.started,
        lines: (id) => (id === 'codex' ? codexPlan.statusLines({ planDir: engineAgents.planDirFor(engineAgents.AGENTS.find((a) => a.engine === 'codex')) }) : []) }));
    } catch (e) { log(`Show Status: ${(e && e.message) || e}`); }
  }
  /* The Rename and Fork context keys follow the conversation of the chat tab in front: whether its engine can rename or
     fork it (OpenCode says so once it has started). With no chat tab in front they say what OpenCode can do. The
     commands check the conversation they are given again, since a tab's context menu can be opened on a tab behind. */
  let capsShown = '';
  /* A temporary Codex conversation is an ordinary Codex thread, which Codex writes down with its first message: until
     then Codex keeps no record of it to hold a name, so one with no message yet cannot be renamed. Once it has one it is
     renamed as any other, the hourglass drawn before its title and never stored in it. Set once the temporary
     conversations are known (below). */
  let unnamable = () => false;
  const canRenameHere = (id) => backend.canRename(id || undefined) === true && !(id && unnamable(id));
  const noteRename = () => {
    let id = '';
    try { const tab = activeTab(); id = ap.isChatTab(tab) ? ap.sessionOfUri(tab.input.uri) || '' : ''; } catch (_) { id = ''; }
    const rename = canRenameHere(id), fork = backend.canFork(id || undefined) === true;
    let codexFront = false;
    try { codexFront = !!id && backend.engineOf(id) === 'codex'; } catch (_) { codexFront = false; }
    /* `chats` is defined further down this function: a call before that line reads false rather than throwing. */
    let findBar = false;
    try { findBar = findBarTab(id, chats); } catch (_) { findBar = false; }
    /* Each chat tab is judged by its own conversation, so a tab behind the one in front gets the right entries. */
    const renamable = [], codexTabs = [];
    try {
      for (const g of vscode.window.tabGroups.all) for (const tab of g.tabs) {
        if (!ap.isChatTab(tab)) continue;
        const sid = ap.sessionOfUri(tab.input.uri) || '';
        if (!sid) continue;
        if (canRenameHere(sid)) renamable.push(tab.input.uri.path);
        if (backend.engineOf(sid) === 'codex') codexTabs.push(tab.input.uri.path);
      }
    } catch (_) { /* no tab groups yet */ }
    const key = JSON.stringify([rename, fork, codexFront, findBar, renamable, codexTabs]);
    if (key === capsShown) return;
    capsShown = key;
    Promise.resolve().then(() => Promise.all([vscode.commands.executeCommand('setContext', CONTEXT_RENAME, rename),
      vscode.commands.executeCommand('setContext', CONTEXT_FORK, fork),
      vscode.commands.executeCommand('setContext', CONTEXT_CODEX_FRONT, codexFront),
      vscode.commands.executeCommand('setContext', CONTEXT_FIND_BAR, findBar),
      vscode.commands.executeCommand('setContext', CONTEXT_RENAME_TABS, renamable),
      vscode.commands.executeCommand('setContext', CONTEXT_CODEX_TABS, codexTabs)])).catch(() => { capsShown = ''; });
  };
  const noteFork = noteRename;
  /* The version is known once a conversation has started OpenCode in this window. OpenCode 1 keeps no work plan, and
     plan.checkVersion() tells the user so once. */
  let versionKnown = false;
  const noteVersion = () => {
    noteRename();
    if (versionKnown) return;
    versionKnown = true;
    Promise.resolve().then(() => backend.detect()).then((found) => plan.checkVersion(found.version), () => { versionKnown = false; });
  };
  /* An agy older than 1.5.15 deletes all but its 500 most recent saved conversations each time it starts, and one older
     than 1.5.20 lists the Antigravity app's conversations, which cannot go on: an Antigravity conversation that opens
     here on one says so once for each such version (src/host/agy-prune-notice.js). */
  const agyPrune = require('./src/host/agy-prune-notice').createAgyPruneNotice({ vscode, memo: context.globalState, log });
  /* Set once the session list's source exists (sessionSource below). */
  let sessionListChanged = () => {};
  async function refound(r) {
    capsShown = '';
    versionKnown = false;
    let found = null;
    try { found = await backend.detect(); } catch (e) { log(`looking for OpenCode after the download: ${(e && e.message) || e}`); }
    noteRename();
    nudge();
    sessionListChanged();
    if (found && path.resolve(found.path) !== path.resolve(r.path)) {
      tell(`The downloaded OpenCode is in ${r.path}, but the one at ${found.path} is still used because it is found first.`);
    } else {
      tell(`OpenCode${found && found.version ? ` ${found.version.text}` : ''} is ready for new conversations.`);
    }
    /* The link over TODO comments looks for OpenCode again, for a window where it picks OpenCode. */
    try { codexCmds.lookAgain(); } catch (_) { /* not made yet */ }
    /* The OpenCode conversations whose tabs found no OpenCode, or one too old, open in them now. */
    if (found && !require('./src/opencode/server').tooOld(found.version)) {
      try { editor.reopenFailed(reopensAfterDownload); } catch (e) { log(`opening the tabs that found no OpenCode again failed: ${(e && e.message) || e}`); }
    }
  }
  /* A tab's failure that a downloaded OpenCode can end. */
  const reopensAfterDownload = (f) => (f.code === 'notFound' || f.code === 'tooOld') && (!f.engine || f.engine === 'opencode');
  /* Whether the path setting names the OpenCode to use, which a download does not take the place of. */
  const openCodeConfigured = () => !!String(vscode.workspace.getConfiguration(brand.prefix).get('opencode.path') || '').trim();
  const models = createModels({ vscode, listModels: () => backend.listModels(), startModels: () => backend.startModels({ cwd: folder() }), memo: context.globalState, kept: startKept, log });
  const locks = createLocks({ dir: path.join(paths.root(), 'locks'), window: windowToken(context.workspaceState, WINDOW_KEY), log });
  subs.push(locks);
  /* The chat pages' part of the record of the answers sent from Agent Tower's Answer view (src/answer-log.js): a page
     that sends an answer the Answer view left in its box says so in a file of its own there, and takes that back if the
     message comes back unsent. Not in Restricted Mode, where the record is not kept. */
  const answerLog = require('../src/answer-log');
  const answerLogDir = () => path.join(require('../src/files').sharedHome(), answerLog.DIR);
  const answerMarks = {
    sent: (sessionId, sourceOk, text) => (vscode.workspace.isTrusted === false || !answerLog.looksLikeAnswer(text) ? null
      : answerLog.markSent(answerLogDir(), { sessionId, sourceOk, text, window: windowToken(context.workspaceState, WINDOW_KEY) })),
    unsent: (mark) => answerLog.unmark(answerLogDir(), mark),
  };
  /* `made` keeps a session this window has just created until its chat tab opens it. `folders` keeps the folder of each
     listed or forked session, so that opening it starts it there. */
  const made = new Map();
  /* What a conversation this window started says on its first page about the model and effort it started with
     (src/engines/start-choice.js noteText), by its id. */
  const startNotes = new Map();
  /* The conversations whose page here has said what they opened with that was none of their own (openNoteText,
     makeConversation), each once. */
  const openNoted = new Set();
  const folders = new Map();

  let toldAuth = 0;
  const onAuth = (ev) => {
    if (!ev || ev.type !== 'turnEnd' || !ev.error || ev.error.kind !== 'auth' || Date.now() - toldAuth < 60000) return;
    toldAuth = Date.now();
    backend.bedrockStatus().then((status) => {
      if (status && status.state === 'authFailed') return settings.show(settings.describe({ status, models: [] }));
      return undefined;
    }).catch(() => {});
  };

  /* A conversation's work plan folder: OpenCode's plugin's for an OpenCode conversation, and for a Claude Code or Codex
     one the folder that agent's source reads (engine-source.js planDirFor). */
  const engineAgents = require('./src/host/engine-source');
  const planDirOf = (id) => {
    const e = backend.engineOf(id);
    const agent = engineAgents.AGENTS.find((x) => x.engine === e);
    return agent ? engineAgents.planDirFor(agent) : workplan.planDir();
  };
  const replies = createReplyFiles({ dir: (id) => planDirOf(id), log });
  /* Set once the session manager exists: changes a conversation's model for a supervisor. */
  let modelChanges = null;
  const modelFiles = createModelFiles({ dir: (id) => planDirOf(id), models: (current) => models.shown(current),
    /* The conversation's own title goes with it: the window has none for it yet while the conversation opens. */
    told: (id, change, rec, title) => { if (modelChanges) modelChanges.told(id, change, rec, title); },
    /* A Claude Code or Codex conversation's file names that agent's source and its models as that agent does
       (docs/protocol.md, Model files). */
    as: (id) => {
      const a = engineAgents.AGENTS.find((x) => x.engine === backend.engineOf(id));
      return a ? { agent: a.id, prefix: `${a.engine}/` } : null;
    },
    log });
  /* The plugin's message_conversation calls, for Agent Tower's madeRequest(). */
  const engineOfId = (id) => { try { return backend.engineOf(id) || ''; } catch (_) { return ''; } };
  /* A Claude Code conversation this window does not run, in a terminal or as a claude --bg session, is confirmed from
     its transcript (src/host/messages.js). */
  const claudeAgent = engineAgents.AGENTS.find((a) => a.engine === 'claude');
  const messageChecks = createMessageChecks({ isOpen: (id) => !!manager && manager.has(id), engineOf: engineOfId, log,
    transcriptOf: (id) => require('../src/engines/claude/sessions').transcriptOf(id, { env: { ...process.env, CLAUDE_CONFIG_DIR: claudeAgent.home(process.env, os.homedir()) } }) });
  subs.push(messageChecks);
  const superviseChecks = createSuperviseChecks({ isOpen: (id) => !!manager && manager.has(id), engineOf: engineOfId, log });
  subs.push(superviseChecks);
  /* Which conversations are temporary, under the source each belongs to: OpenCode's under this window's source id,
     attached to Agent Tower once that source is registered (below); Claude Code's and Codex's under the ids of their
     sources, attached now, whichever extension registers those sources. */
  const temporaries = temporary.createTemporaries({ sources: { opencode: ap.ID, ...Object.fromEntries(engineAgents.AGENTS.map((a) => [a.engine, a.id])) },
    engineOf: (id) => backend.engineOf(id), log });
  subs.push(temporaries);
  /* Which conversations a scheduled task will send to, as Agent Tower's core has them: their tabs have the alarm clock
     before the title, after the hourglass of a temporary one (dressTitle). */
  const alarms = scheduledPage.alarms(core && core.scheduledTasks, { engineOf: (id) => engineOfId(id) || hostEngine(id) });
  subs.push(alarms);
  const dressTitle = (id, t) => {
    const a = alarms.is(id) ? marks.withAlarm(t) : t;
    return temporaries.is(id) ? marks.withTemporary(a) : a;
  };
  /* Whether this window has conversation `id` open with no message and no reply yet, and no earlier turns on a page of
     it. false when it has neither its record nor a page of it here: Codex's own answer to the rename then decides. */
  const noMessageYet = (id) => {
    const s = manager && manager.snapshot(id);
    const pages = pagesOf(id);
    if (!s && !pages.length) return false;
    if (s && (s.lastUserAt > 0 || s.lastReplyAt > 0)) return false;
    return !pages.some((c) => c.state.earlier || c.state.items.some((it) => it.kind === 'user' || it.kind === 'text'));
  };
  /* The temporary Codex conversations last found with no message yet, whose Rename comes with their first message. */
  const namedLater = new Set();
  unnamable = (id) => {
    let no = false;
    try { no = backend.engineOf(id) === 'codex' && temporaries.is(id) && noMessageYet(id); } catch (_) { no = false; }
    if (no) namedLater.add(id); else namedLater.delete(id);
    return no;
  };
  subs.push(temporaries.onDidChange(() => noteRename()));
  const temps = temporaries.of('opencode');
  if (core) for (const a of engineAgents.AGENTS) temporaries.of(a.engine).attach(core);
  /* Whether conversation `id` goes on with no page of it in this window: in the conversation host it does, as it does
     with its window closed, unless it is temporary. Closing the last page of a temporary conversation means the user is
     done with it (docs/temporary-conversations.md, After you close it): the turn it runs stops there, a permission or a
     question it waits on is declined, and Agent Tower deletes it once its grace period is over. */
  const outlivesPage = (id) => backend.usesHost && !temporaries.is(String(id || ''));
  const supervisorMarks = createSupervisorMarks({ log });
  subs.push(supervisorMarks);
  supervisorMarks.check();
  const plainTitle = (title) => marks.withoutMarks(title);
  const autoEdit = autoEditing.createAutoEdit({ memo: context.workspaceState });
  const interrupted = createInterrupted({ store: () => path.join(context.globalStorageUri.fsPath, 'interrupted-turns'), log });
  const unsent = createUnsent({ store: () => path.join(context.globalStorageUri.fsPath, 'unsent-messages'), log });
  unsent.prune();
  /* The conversations with a reply nobody here has looked at, so that a reload keeps their envelope (unseen-record.js). */
  const unseenRecord = createUnseenRecord({ memo: context.workspaceState });
  let manager = null;
  /* The messages typed in Claude Code, OpenCode and Codex conversations, for Up on a page of the same kind
     (src/host/prompt-recall.js); what it has not written yet is written as the window closes (deactivate), and what a
     window closing before could no longer write is put in first. */
  foldClosingPrompts(context.globalState, closingWrites.dirOf('prompts')).catch((e) => log(`prompt recall: ${(e && e.message) || e}`));
  const recall = createPromptRecall({ memo: context.globalState });
  /* What each conversation's opening is waiting for, which the log names when a tab's conversation is slow to open
     (src/host/chat-editor.js slowOpen); left as it was by an opening that failed, until the next one. */
  const openingStages = new Map();
  /* Agent Tower's own window tests hold each opening at its first stage while the file AGENT_TOWER_CHAT_TEST_HOLD_OPEN
     names exists, across reloads too, so that they can read the block a tab shows while it waits
     (test/vscode/chat/lib/opening-splash.js). Nothing is held anywhere else. */
  const holdFile = process.env.AGENT_TOWER_CHAT_TEST_CONTROL ? String(process.env.AGENT_TOWER_CHAT_TEST_HOLD_OPEN || '') : '';
  const testHold = async () => { while (holdFile && fs.existsSync(holdFile)) await new Promise((r) => setTimeout(r, 100)); };
  /* The backend's session object each conversation the manager opens was made over (makeConversation): an opening a
     tab gave up, as stuck, may end with the very object a later one was handed, which the backend gives each opening
     of a conversation it has open, and is not disposed then (session-manager.js abandon()). */
  const innerOf = new WeakMap();
  /* Where the events the conversation host gives a conversation anew go: its entry, a conversation still opening, and
     the pages that show it (src/host/reset-history.js). */
  const resets = createResets({ historyFor, entryOf: (id) => (manager ? manager.get(id) : null),
    pagesOf: (id) => [...chats].filter((c) => !c.disposed && c.conversation && c.conversation.id === id) });
  manager = createSessionManager({
    unseen: (id) => unseenRecord.has(id),
    locks,
    sameConversation: (a, b) => (innerOf.get(a) || a) === (innerOf.get(b) || b),
    goesOn: (id) => outlivesPage(id),
    hosted: () => backend.usesHost,
    keepInterrupted: (id) => interrupted.save(id),
    keepUnsent: (id, items) => unsent.keep(id, items),
    makeConversation: async ({ id }) => {
      openingStages.set(id, backend.usesHost ? "the conversation host's answer" : 'its agent');
      if (holdFile) await testHold();
      let inner = made.get(id);
      let openSaid = [];
      if (!inner) {
        try {
          /* The window's folders, none or more: where a Codex conversation whose own folder is gone goes on. */
          const here = (vscode.workspace.workspaceFolders || []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath);
          if (backend.engineOf(id) === 'codex') beforeCodex();
          const openHere = () => backend.session(id, { ...(folders.has(id) ? { cwd: folders.get(id) } : {}), folders: here });
          inner = await (hostLetGo ? hostLetGo.open(id, openHere, backend.engineOf(id)) : openHere());
          /* What its agent says about a model or effort it opened with that was none of its own (Claude Code's
             chosenFor): grey lines after its history, once in this window. */
          const said = Array.isArray(inner && inner.openNotes) ? inner.openNotes.filter((t) => typeof t === 'string' && t) : [];
          if (said.length && !openNoted.has(id)) { openNoted.add(id); openSaid = said; }
        } catch (e) {
          if (e && e.code === 'notKept') replaceNotKept(id, e);
          usedEngine(await askedEngine(id), e);
          throw e;
        }
        usedEngine(backend.engineOf(id));
      }
      made.delete(id);
      noteVersion();
      let events = [];
      /* What comes while the rest is read below goes with the history: nothing else here listens to it yet. */
      let took = () => [];
      /* Why the history could not be read, for the page's Couldn't load messages bar (ChatPanel reloadHistory). */
      let historyFailed = '';
      /* Drawn as the grey lines a page's noteLine() draws, where the conversation goes on from. */
      const noted = openSaid.map((t) => ({ type: 'other', kind: 'localCommand', title: t, at: Date.now() }));
      /* Events the host gives anew from here on, until its page is made, are what that page is made from, these lines
         after them. */
      const anew = resets.watch(id, noted);
      openingStages.set(id, 'its history');
      try { ({ events, took } = await historyFrom(inner)); } catch (e) { historyFailed = String((e && e.message) || e || 'unknown'); log(`history of ${id}: ${(e && e.message) || e}`); }
      /* The goal achieved last while the conversation was open, which its engine keeps and Codex's replay lacks
         (contract.js achievedGoal()): the replay ends with it, so that the page labels the turn that achieved it. */
      if (typeof inner.achievedGoal === 'function') {
        const achieved = await Promise.resolve().then(() => inner.achievedGoal()).catch(() => null);
        if (achieved && typeof achieved === 'object') events = [...(Array.isArray(events) ? events : []), { type: 'goal', achieved }];
      }
      if (noted.length) events = [...(Array.isArray(events) ? events : []), ...noted];
      /* Loads the model list too: drawing a restored reply's context share needs the model's context window. A Codex
         conversation opens while Codex lists its models, as on Codex's page: each reply's figures carry the window it
         ran with, and the page lists the models once they come. */
      const listing = models.list().catch(() => null);
      openingStages.set(id, 'the model list');
      if (inner.engine !== 'codex') await listing;
      openingStages.set(id, 'the rest of its page');
      /* Claude Code and Codex start with the model their settings give; OpenCode's default may not be one the user
         wants. A new OpenCode conversation is started on the model set for new OpenCode conversations, else the one
         picked last (src/engines/start-choice.js), and is opened on the model it has, also one picked on its page before
         its first message. One that has had no turn yet, whatever else its history holds (its options, its model), asks
         before its first message while OpenCode lists neither (models.js startListed). */
      const fresh = inner.engine === 'opencode' && !hadTurn(events);
      const conv = withModelChoice(inner, {
        needsChoice: fresh && !models.startListed(),
        choose: () => models.pick(undefined, { agent: 'opencode', firstMessage: true }),
        tell,
      });
      innerOf.set(conv, inner);
      if (inner.engine === 'codex') gateTurns(conv, () => codexReady.turn(), codexTrustWait);
      /* The version of the agy it runs on, read when agy started; a notice about it waits for nothing. */
      if (inner.engine === 'antigravity') agyPrune.watch(conv);
      /* Thinking and the permission mode chosen in a Claude Code conversation are what the next new one starts with, as
         in Claude Code (src/host/claude-settings.js noteChoice, which a mode reached by Shift+Tab tells when its run of
         presses began: `cycle`); a change with `keep: false`, which the user did not choose, is not kept. `o` goes on
         to the conversation, Bypass permissions' `confirmed` with it (src/ui/chat-panel.js confirmOption). */
      if (inner.engine === 'claude') {
        const set = conv.setOption.bind(conv);
        conv.setOption = (optionId, value, o) => Promise.resolve(o === undefined ? set(optionId, value) : set(optionId, value, o)).then((r) => {
          if (o && o.keep === false) return r;
          Promise.resolve(noteClaudeChoice(context.globalState, optionId, value, { cycle: o ? o.cycle : undefined })).catch((e) => log(`keeping the ${optionId} chosen failed: ${(e && e.message) || e}`));
          return r;
        });
      }
      autoEditing.guard(conv, { enabled: () => autoEdit.get(id), folder: () => conv.cwd || (folders.get(id) || ''),
        answer: (requestId) => saveEdited().then(() => conv.respond(requestId, 'allowOnce')), log });
      const since = took();
      events = [...events, ...since];
      conv.saved = anew.given() || historyFor(events);
      anew.hand(conv);
      conv.historyFailed = historyFailed;
      /* What the engine sent while the history was read, such as the background terminals Codex reports for a
         conversation it opens again, which the session manager takes in as they came (sinceHistory). */
      conv.sinceHistory = since;
      conv.on(onAuth);
      /* A Claude Code conversation drawn again from its whole history (src/engines/contract.js historyReplaced), which
         its pages draw in place of theirs (ChatPanel), is what a tab opened later shows. In the conversation host that
         is its reset (onDidReset above). */
      if (inner.engine === 'claude') conv.on((ev) => { if (ev && ev.type === 'historyReplaced' && Array.isArray(ev.events)) conv.saved = historyFor(ev.events); });
      /* What the user types in a Claude Code, OpenCode or Codex conversation, for Up on a page of the same kind
         (src/host/prompt-recall.js); in a Codex conversation, the first message of one that waited for it among them. */
      if (PROMPT_KINDS.includes(inner.engine)) { const kind = inner.engine; conv.on((ev) => recall.recordEvent(kind, ev, conv.cwd)); }
      /* The messages it gets, its background work with the Bash calls that may stop it, and its turns' starts and ends,
         which say whether its latest turn ended with an error, for the supervisors this window carries out
         (src/supervisors/window-events.js). */
      {
        const key = require('../src/supervisors/keys').keyOf(require('../src/agent-host/module-api').sourceIdOf(inner.engine), id);
        const windowEvents = require('../src/supervisors/window-events');
        const wanted = (ev) => !!ev && (ev.type === 'userMessage' || ev.type === 'background' || ev.type === 'turnStart' || ev.type === 'turnEnd'
          || (ev.type === 'toolCall' && ev.name === 'Bash'));
        if (key) conv.on((ev) => { if (wanted(ev)) windowEvents.emit({ key, ev }); });
      }
      replies.track(id, conv, events);
      retitles.track(id, conv, events);
      messageChecks.track(id, conv);
      superviseChecks.track(id, conv);
      modelFiles.track(id, conv);
      /* In the conversation host a turn goes on while the window reloads, and its events from here (the ones since
         history() are in conv.saved, above) come before the first page of the conversation is made (show()) and
         subscribes: they are kept for that page. */
      if (backend.usesHost) require('./src/host/late-events').keepLate(conv);
      openingStages.delete(id);
      return conv;
    },
    isLooking: (id) => {
      const p = manager.panelOf(id);
      return !!p && p.active && p.visible && vscode.window.state.focused;
    },
    log,
  });
  subs.push(manager);
  subs.push(manager.onDidChange((e) => { const s = e && manager.snapshot(e.sessionId); if (s) unseenRecord.note(s.sessionId, s.unseen === true); }));
  /* A temporary Codex conversation's first message gives its tab's menu and its page the Rename it had not. */
  subs.push(manager.onDidChange((e) => { const id = e && e.sessionId; if (id && namedLater.has(id) && !unnamable(id)) noteRename(); }));
  modelChanges = createSetModel({
    manager,
    models: () => models.list().then(() => models.shown()),
    engineOf: (id) => backend.engineOf(id) || hostEngine(id) || '',
    files: modelFiles,
    /* A conversation whose agent goes on in the conversation host with no window showing it changes now, opened here
       with no page (openUnshown below). */
    inHost: (id) => hostUnshown(id),
    openUnshown: (id) => openUnshown(id),
    letGo: (id) => manager.letGo(id),
    /* A Codex conversation keeps no model file while the work plan is off, and a model change is refused then. */
    planOn: () => codexPlanOn(false),
    keep: (id, choice) => backend.keepSupervisorChoice(id, choice),
    title: (id) => { const s = manager.snapshot(id); return s ? marks.withoutMarks(s.title) : ''; },
    notify: (text) => { Promise.resolve(noticeTime.info(vscode, text)).catch(() => {}); },
    changed: (id, model) => { for (const c of chats) if (!c.disposed && c.conversation && c.conversation.id === id && typeof c.modelChanged === 'function') c.modelChanged(model); },
    language: () => languageOf(String(vscode.workspace.getConfiguration(brand.prefix).get('supervisorBadgeLanguage') || 'auto'), vscode.env.language),
    log,
  });

  /* Agent Tower feeds the plan bar on each chat page once this extension has registered with it. */
  const planBar = createPlanBar({
    on: () => vscode.workspace.getConfiguration(brand.prefix).get('planBar', true) !== false,
    sourceOf: (id) => agentSourceOf(backend ? backend.engineOf(id) : ''),
    run: (command, arg) => vscode.commands.executeCommand(command, arg),
    log,
  });
  subs.push(planBar, vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(`${brand.prefix}.planBar`)) planBar.settingChanged(); }));
  /* The other copy's folders a Claude Code or Codex conversation's plan is read from while that copy keeps the plans in
     Agent Tower's place (src/host/claude-work-plan.js and codex-work-plan.js plansFrom). */
  const plansFrom = (engine) => {
    try { return engine === 'claude' ? claudePlan.plansFrom() : engine === 'codex' ? codexPlan.plansFrom() : []; } catch (_) { return []; }
  };
  const planAsks = createPlanAsks({ dir: (id) => {
    const e = backend.engineOf(id);
    return e === 'claude' || e === 'codex' ? engineAgents.readDirOf(plansFrom(e), planDirOf(id), id) : planDirOf(id);
  } });

  /* The user's time zone, as the last chat page to load reported it. The plugin's time-zone hook reads it from this
     machine's file in the plans folder (shared/host/hook-settings.js zoneFile). */
  const memo = context.globalState && typeof context.globalState.get === 'function' ? context.globalState : null;
  /* The order other conversations' senders first spoke in each conversation, for the colours of their marks, every
     window's (src/host/peer-order.js). */
  const peerOrder = memo ? require('./src/host/peer-order').createPeerOrder({ memo }) : null;
  /* The slash commands each agent listed last, for its folder and channel (ChatPanel's commandsStore). */
  const knownCommands = require('./src/host/known-commands');
  const commandsStore = context.workspaceState && typeof context.workspaceState.get === 'function' ? knownCommands.createCommandsStore({ state: context.workspaceState }) : null;
  if (memo) knownCommands.forgetGlobalLists(memo);
  let timeZone = memo ? String(memo.get(ZONE_KEY, '') || '') : '';
  /* When a chat page in this window last sent anything. */
  let pageHeardAt = 0;
  /* The settings a user chose in Claude Code Plus, carried over once (src/host/plus-settings.js). */
  takePlusSettings({ vscode, state: context.globalState, workspaceState: context.workspaceState, log, tell }).catch(() => {});
  /* agentTower.chat.model, the one model setting of every agent's new conversations, carried to the model setting of the
     agent it names and taken out (src/host/new-settings.js takeOldModel); a new conversation waits for it
     (newConversationId). */
  const oldModelTaken = newSettings.takeOldModel({ vscode, log }).catch((e) => log(`carrying agentTower.chat.model over failed: ${(e && e.message) || e}`));
  /* The two settings that let a Claude Code conversation reopen with Claude Code's own default model and effort, taken
     out where they are set: every existing conversation keeps its own (src/host/new-settings.js takeGone). */
  newSettings.takeGone({ vscode, log }).catch((e) => log(`taking out settings that are gone failed: ${(e && e.message) || e}`));
  /* Agent Tower's own renamed settings, carried to their new names once (src/host/renamed-settings.js); the link over TODO
     comments waits for it (codexCmds below). */
  const renamedSettings = takeRenamedSettings({ vscode, state: context.globalState, workspaceState: context.workspaceState, log, tell });
  /* Claude Code's work plan plugin (src/host/claude-work-plan.js). */
  /* The Supervisor panel's Stop the old process, while the Claude Code engine can stop one of its processes
     (src/host/claude-process-stop.js). */
  subs.push(require('./src/host/claude-process-stop').offerClaudeStop({ engine: () => backend.engine('claude') }));
  const claudePlan = createClaudeWorkPlan({ vscode, storage: context.globalStorageUri.fsPath, log, zone: () => timeZone });
  subs.push(claudePlan);
  claudePlan.start().catch((e) => log(`Claude Code work plan: ${(e && e.message) || e}`));
  /* Antigravity's work plan plugin (src/host/antigravity-work-plan.js): installed at activation, turned off in the token
     mode's Interface features; agy is asked whether it keeps the plugin off for a review of its hooks through the
     Antigravity engine, once the engines are made. */
  const antigravityPlan = createAntigravityWorkPlan({ vscode, storage: context.globalStorageUri.fsPath, log, zone: () => timeZone,
    engine: () => (backend && typeof backend.engine === 'function' ? backend.engine('antigravity') : null),
    engines: () => (backend && typeof backend.engines === 'function' ? backend.engines() : []) });
  subs.push(antigravityPlan);
  antigravityPlan.start().catch((e) => log(`Antigravity work plan: ${(e && e.message) || e}`));
  /* Codex's work plan plugin (src/host/codex-work-plan.js). */
  /* The plugin's hooks are asked about only once a Codex conversation here is about to start a turn, on the Codex pages
     (src/host/codex-trust-ask.js). */
  /* Whether a Claude Code, Codex or Antigravity conversation can be a supervisor here: the token mode does not unload the
     work plan plugin, which gives a supervisor its tools and its list each turn; for Codex, also while the work plan is
     on and Codex loads this copy of the plugin (nothing on the row above the plan); for Antigravity, while the work plan
     is on and Antigravity loads this build's copy (planOn with `full`). OpenCode's plugin gives its tools in every mode,
     so an OpenCode conversation is listed in every mode. */
  const supervisesWith = (engine) => {
    try {
      if (engine === 'opencode') return true;
      if (tokenMode.unloadsPlugin(tokenMode.modeNow(vscode))) return false;
      if (engine === 'codex') return codexPlan.settings().workPlan !== false && !codexPlan.planNotice();
      if (engine === 'antigravity') return antigravityPlan.planOn(true);
      return true;
    } catch (_) { return true; }
  };
  /* The plugins that can be off where their agent has a work plan, each with whether it runs (the sources' planOn). */
  const pluginPlanOn = Object.freeze({ codex: (full) => codexPlanOn(full), antigravity: (full) => antigravityPlan.planOn(full) });
  /* Codex reading config.toml again once the hooks are trusted, which the messages the window sends wait for. */
  const trustReload = createTrustReload(require('./src/host/codex-config-reload').createConfigReload({ engine: () => backend.statusEngine('codex'), log }));
  const codexPlan = createCodexWorkPlan({ vscode, storage: context.globalStorageUri.fsPath, log, zone: () => timeZone,
    channels: createChannels({ vscode, section: brand.prefix, engine: { id: 'codex', label: 'Codex' }, log }).channels,
    /* The conversations already open then run the hooks from their next turn (src/host/codex-config-reload.js). */
    onTrusted: () => trustReload.run() });
  codexReady.turn = async () => { await codexPlan.beforeTurn(); await trustReload.settled(); };
  subs.push(codexTrustWait.from(codexPlan));
  subs.push(codexPlan);
  /* While the plugin's hooks wait for trust, Codex skips them, and with them a Codex supervisor's list and the word that
     its skill changed: Agent Tower tells each Codex supervisor so itself (src/host/codex-hooks-notice.js), when the hooks
     waiting change and, until it has been received, at each look after. */
  {
    const hooksNotice = require('./src/host/codex-hooks-notice').createCodexHooksNotice({ log,
      dir: path.join(require('../src/files').sharedHome(), 'supervisors'),
      isCodex: (sourceId) => engineRegistry.engineOfSource(sourceId) === 'codex',
      deliver: (sourceId, sessionId, text) => (core && typeof core.deliver === 'function' ? core.deliver({ sourceId, sessionId, text })
        : Promise.resolve({ outcome: 'notReceived', reason: "Agent Tower's core is not running in this window" })) });
    const lookHooks = () => { const w = codexPlan.waitingHooks(); if (w.length) hooksNotice.look(w); };
    subs.push(codexPlan.onDidChangeHooks(lookHooks));
    const hooksTimer = setInterval(lookHooks, 60000);
    if (typeof hooksTimer.unref === 'function') hooksTimer.unref();
    subs.push({ dispose: () => clearInterval(hooksTimer) });
  }
  codexPlan.start().catch((e) => log(`Codex work plan: ${(e && e.message) || e}`));
  /* A minute after the start, the plans of Codex conversations that no longer exist go (src/host/plan-sweep.js). */
  const codexAgent = engineAgents.AGENTS.find((a) => a.engine === 'codex');
  const planSweep = require('./src/host/plan-sweep').createPlanSweep({ planDir: () => engineAgents.planDirFor(codexAgent),
    codexHome: () => codexAgent.home(process.env, os.homedir()), trusted: () => vscode.workspace.isTrusted !== false, log });
  subs.push(planSweep);
  planSweep.start();
  /* Whether the work plan runs in Codex here (src/codex-plan-on.js): the token mode and
     agentTower.chat.workPlan keep it on; with `full`, also outside Restricted Mode, with the plugin installed in Codex
     and no other copy keeping the plans. The Codex source lists 'supervise' and 'setModel' and gives plan paths by it,
     and a supervisor's model change to a Codex conversation is refused while it is off. */
  const codexPlanState = require('../src/codex-plan-on').createCodexPlanOn({ home: () => codexAgent.home(process.env, os.homedir()) });
  codexPlanOn = (full) => {
    let values = null;
    try { values = require('../src/engines/codex/plugin').settingsValues(codexPlan.settings()); } catch (_) { values = null; }
    if (!codexPlanState.on(values)) return false;
    return !full || (vscode.workspace.isTrusted !== false && codexPlanState.loaded() && !codexPlan.plansFrom().length);
  };
  const planOnChanged = () => { codexPlanState.again(); codexPlanOnChanged.fire(); };
  subs.push(codexPlanOnChanged, codexPlan.onDidChangeNotice(planOnChanged), codexPlan.onDidChangePlansFrom(planOnChanged),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('agentTower.tokenMode') || e.affectsConfiguration(CODEX_PLAN_KEYS.workPlan)) planOnChanged(); }));
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(planOnChanged));
  /* For OpenCode's plugin, Claude Code's (claudePlan), Codex's (codexPlan) and Antigravity's (antigravityPlan). */
  const writeZone = (zone) => {
    if (!zone || vscode.workspace.isTrusted === false) return;
    const dir = workplan.planDir();
    try { if (hookSettings.writeClientZone(dir, zone, { machine: machineName() })) log(`time zone written for the plugin in ${dir}: ${zone}`); } catch (e) { log(`writing the time zone failed: ${e.message}`); }
    claudePlan.writeZone(zone);
    codexPlan.writeZone(zone);
    antigravityPlan.writeZone(zone);
  };
  writeZone(timeZone);

  const chats = new Set();
  /* The banner of an OpenCode or Antigravity page while its program waits to start again with new settings
     (src/host/engine-restart.js): each page of that engine's conversations hears when it changes. */
  const engineRestart = createEngineRestart({ engine: (id) => backend.engine(id), log,
    onChange: (id) => { for (const c of chats) if (!c.disposed && c.conversation && c.conversation.engine === id) c.postEngineRestart(); } });
  subs.push(engineRestart);
  /* The turns Agent Tower starts on its own in an OpenCode conversation a page of this window shows: the wake-ups its
     model sets and, on Linux, the notices that a command it left detached is no longer running. A page held while a
     program outside Agent Tower writes the conversation sends neither. Only the window tests shorten the waits. */
  const testWaits = (name) => { const n = Number(process.env.AGENT_TOWER_CHAT_TEST_CONTROL ? process.env[name] : NaN); return Number.isFinite(n) && n >= 0 ? n : undefined; };
  const idleTurns = createIdleTurns({ log, settleMs: testWaits('AGENT_TOWER_CHAT_TEST_SETTLE_MS'),
    canSend: (id) => ![...chats].some((c) => !c.disposed && c.conversation && c.conversation.id === id && c.readOnly && c.readOnly.outside) });
  const openCodeOn = (key) => vscode.workspace.isTrusted !== false && tokenMode.effective(vscode, key) !== false;
  const ocWakeups = createWakeups({ turns: idleTurns, dir: () => workplan.planDir(), enabled: () => openCodeOn(`${brand.prefix}.opencode.wakeUps`), log });
  /* With the conversations in the conversation host, which tells those no window shows, each end is claimed where the
     host claims its own, so that one end is told once; one whose notice still waits as its last page here closes, or
     as this window goes, is given back for the host to tell (detached-ends.js). The page lets go of its gate before
     the conversation's session here lets go of the host (chat-editor.js attach(), deactivate()), so that the claim is
     back by the time the host looks. */
  const ocEnds = detaching.supported() ? createDetachedEnds({ turns: idleTurns, enabled: () => openCodeOn(`${brand.prefix}.opencode.detachedEndNotices`), log,
    quietMs: testWaits('AGENT_TOWER_CHAT_TEST_BATCH_MS'), maxMs: testWaits('AGENT_TOWER_CHAT_TEST_BATCH_MS'),
    ...(inHost ? { claim: claimEnd(path.join(require('../src/agent-host/dirs').dirs().run, OPENCODE_TOLD_DIR)) } : {}) }) : null;
  subs.push(ocWakeups, ...(ocEnds ? [ocEnds] : []), idleTurns);
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(tokenMode.SETTING) || e.affectsConfiguration(`${brand.prefix}.opencode.wakeUps`)) ocWakeups.refresh();
  }));
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => ocWakeups.refresh()));
  /* What an OpenCode conversation's agent map shows of its wake-up, and its Remove (src/host/agent-map.js wakeupsOf). */
  const openCodeMap = (id) => ({
    engine: false,
    wakeups: () => ocWakeups.list(id),
    act: (entry, action) => (entry && entry.kind === 'wakeup' && action === 'remove' ? ocWakeups.remove(id) : Promise.reject(new Error('This cannot be done from here.'))),
    onDidChange: (fn) => ocWakeups.onDidChange((ev) => { if (ev && ev.sessionId === id) fn(); }),
  });
  /* Undo and Redo from VS Code's Edit menu and the Command Palette, while a chat tab is in front, go to the page that
     has the focus, which VS Code would give the tab's own history instead (src/host/menu-undo.js). */
  const menuUndo = require('./src/host/menu-undo').create({ vscode, viewType: ap.VIEW_TYPE, log });
  subs.push(menuUndo);
  /* Once the work plan lists other hooks waiting for trust, the open Codex pages read Review hooks again, but for those
     with a message waiting for the first pass (src/host/codex-hooks.js followPlan). */
  subs.push(require('./src/host/codex-hooks').followPlan(codexPlan, () => chats,
    (conv) => codexTrustWait.state(conv).checking === true));
  /* The conversation host gave a conversation's events anew (it restarted, or reloaded it for another window): its
     pages draw it again from them. */
  subs.push(backend.onDidReset(({ id, events }) => {
    const drawn = resets.reset({ id, events });
    log(`${id} was drawn again from the conversation host's events (${Array.isArray(events) ? events.length : 0}, on ${drawn} page(s))`);
  }));
  /* An opening whose entry is made: what the host gives anew goes to that entry from now on. */
  subs.push(manager.onDidChange((e) => { const id = e && e.sessionId; if (id && manager.get(id)) resets.opened(id); }));
  /* The chimes: agentTower.chat.chime where it is set, else what the toolbar's note button last chose in this editor.
     The button sets the setting, so that every window follows it. */
  let soundOn = memo ? memo.get(SOUND_KEY, true) !== false : true;
  const chimeSet = () => {
    const cfg = vscode.workspace.getConfiguration(brand.prefix);
    if (typeof cfg.inspect === 'function') {
      const i = cfg.inspect('chime');
      return i ? [i.workspaceFolderValue, i.workspaceValue, i.globalValue].find((v) => typeof v === 'boolean') : undefined;
    }
    const v = cfg.get('chime');
    return typeof v === 'boolean' ? v : undefined;
  };
  const sound = {
    on: () => { const set = chimeSet(); return set !== undefined ? set : soundOn; },
    set(on) {
      soundOn = on === true;
      if (memo) Promise.resolve(memo.update(SOUND_KEY, soundOn)).catch(() => {});
      Promise.resolve(vscode.workspace.getConfiguration(brand.prefix).update('chime', soundOn, vscode.ConfigurationTarget.Global)).catch(() => {});
      for (const c of chats) c.postSound();
    },
  };
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(`${brand.prefix}.chime`)) for (const c of chats) c.postSound(); }));
  /* VS Code's chat fonts changed: each page takes them again (src/ui/chat-fonts.js), as the Claude Code panel follows them. */
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => { if (chatFonts.KEYS.some((k) => e.affectsConfiguration(k))) for (const c of chats) c.postFonts(); }));
  /* agentTower.chat.promptSuggestions changed: each Claude Code conversation's program is told again (chat-panel.js pauseSuggestions). */
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(`${brand.prefix}.promptSuggestions`)) for (const c of chats) c.pauseSuggestions(true); }));

  /* Focus view, the pinned prompt and the colour of your own messages (agentTower.chat.focusView, .pinPrompt,
     .userMessageColor) go to every chat page as they change; a value set for the colour that is none gets a warning.
     Each conversation keeps its own Focus view once it has been turned on or off in it, and its own subagent filter
     (src/host/view-record.js); agentTower.chat.focusView is what one with no Focus view kept shows. setFocus(on, id,
     from) and setSub(view, id, from) keep them for conversation `id` and show them on that conversation's other pages,
     all but `from`, the page that changed them. */
  const viewRecord = createViewRecord({ memo });
  /* Each conversation's bookmarks, kept for every tab, the sidebar and every window as Claude Code's panel keeps its
     own (src/host/bookmark-store.js); set() gives them to that conversation's other pages. */
  const bookmarkStore = createBookmarkStore({ dir: path.join(context.globalStorageUri.fsPath, 'session-bookmarks'), log });
  const bookmarks = {
    get: (id) => bookmarkStore.get(id),
    set: (id, list, from) => {
      if (JSON.stringify(bookmarkStore.get(id)) === JSON.stringify(list)) return true;
      if (!bookmarkStore.set(id, list)) return false;
      const kept = bookmarkStore.get(id);
      for (const c of chats) if (c !== from && c.conversation && c.conversation.id === id) c.postKeptMarks(kept);
      return true;
    },
  };
  const showElsewhere = (id, from) => { for (const c of chats) if (c !== from && c.conversation && c.conversation.id === id) c.postView(); };
  const view = {
    focus: (id) => {
      const kept = viewRecord.focus(id);
      return kept !== undefined ? kept : vscode.workspace.getConfiguration(brand.prefix).get('focusView', false) === true;
    },
    pin: () => vscode.workspace.getConfiguration(brand.prefix).get('pinPrompt', true) !== false,
    /* How wide messages and the message box can get, in pixels (agentTower.chat.transcriptWidth), as Claude Code's
       panel takes claudeCode.transcriptWidth: full is 100000, which no panel or tab reaches. */
    width: () => ({ narrow: 768, medium: 960, full: 100000 })[vscode.workspace.getConfiguration(brand.prefix).get('transcriptWidth', 'wide')] || 1280,
    setFocus: (on, id, from) => {
      if (!viewRecord.setFocus(id, on === true)) return false;
      showElsewhere(id, from);
      return true;
    },
    sub: (id) => viewRecord.sub(id),
    setSub: (v, id, from) => {
      if (viewRecord.sub(id) === v) return true;
      if (!viewRecord.setSub(id, v)) return false;
      showElsewhere(id, from);
      return true;
    },
    /* Whether the conversation's pages show the agent map in its place (media/agent-map-view.js), kept as its Focus
       view is and shown on its other pages as it changes. */
    map: (id) => viewRecord.map(id),
    setMap: (on, id, from) => {
      if (viewRecord.map(id) === (on === true)) return true;
      if (!viewRecord.setMap(id, on === true)) return false;
      showElsewhere(id, from);
      return true;
    },
    /* Whether that view shows the map as the picture or as tables, kept and shown elsewhere the same way. */
    mapMode: (id) => viewRecord.mapMode(id),
    setMapMode: (mode, id, from) => {
      if (viewRecord.mapMode(id) === mode) return true;
      if (!viewRecord.setMapMode(id, mode)) return false;
      showElsewhere(id, from);
      return true;
    },
    userColor: () => vscode.workspace.getConfiguration(brand.prefix).get('userMessageColor', ''),
    /* The parts of the page a setting turns off (PAGE_PARTS), which the page hides. */
    /* A Codex page's context meter follows Codex's own setting (src/host/codex-settings-panel.js codexContextMeter). */
    partsOff: (engine) => {
      const c = vscode.workspace.getConfiguration(brand.prefix);
      return PAGE_PARTS.filter((k) => (k === 'contextMeter' && engine === 'codex' ? !codexContextMeter(c) : c.get(k, true) === false));
    },
    /* The words of the working line for a conversation of `engine` (agentTower.chat.spinnerVerbs). */
    workingVerbs: (engine) => {
      const verbs = require('./src/host/working-verbs');
      return verbs.verbsFor({ setting: vscode.workspace.getConfiguration(brand.prefix).get('spinnerVerbs'), engine,
        claudeSetting: () => verbs.claudeSetting(require('./src/claude-workplan').configDir(process.env)) });
    },
    /* Only the words the settings list, with their mode ({ mode, verbs } or null), for a Claude Code page. */
    workingList: (engine) => {
      const verbs = require('./src/host/working-verbs');
      return verbs.listedFor({ setting: vscode.workspace.getConfiguration(brand.prefix).get('spinnerVerbs'), engine,
        claudeSetting: () => verbs.claudeSetting(require('./src/claude-workplan').configDir(process.env)) });
    },
  };
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    const color = e.affectsConfiguration(`${brand.prefix}.userMessageColor`);
    if (color || e.affectsConfiguration(`${brand.prefix}.focusView`) || e.affectsConfiguration(`${brand.prefix}.pinPrompt`)) for (const c of chats) c.postView();
    else if ([...PAGE_PARTS, 'spinnerVerbs', 'transcriptWidth'].some((k) => e.affectsConfiguration(`${brand.prefix}.${k}`))) for (const c of chats) c.postView();
    /* Codex pages' own context meter (src/host/codex-settings-panel.js codexContextMeter). */
    else if (e.affectsConfiguration(`${brand.prefix}.codex.contextMeter`)) for (const c of chats) c.postView();
    const typed = color ? String(view.userColor() || '').trim() : '';
    if (typed && !require('./src/ui/chat-panel').ownColor(typed)) {
      noticeTime.warning(vscode, `"${typed}" is not a CSS colour (use for example #90EE90, lightgreen, rgb(144,238,144) or var(--vscode-charts-green)); the colour of your own messages is left as the page draws it.`);
    }
  }));

  const links = createConversationLinks({
    on: () => vscode.workspace.getConfiguration(brand.prefix).get('conversationLinks', true) !== false,
    active: () => chats.size > 0,
    own: () => linkRows(),
    openCore: (target) => vscode.commands.executeCommand('agentTower.openConversation', target),
    openOwn: async (id, handOff, onlyOpen) => {
      const p = manager.panelOf(id);
      if (p) { p.reveal(p.viewColumn); return true; }
      /* With Agent Tower's core, a conversation this window has no page of is handed to the core, which opens it in the
         window of its project (src/views.js openAnywhere). */
      if (handOff) return false;
      /* A supervisor's label or badge opens here only one this window has (conversation-links.js openSession). */
      if (onlyOpen === true && !(locks.holder(id) && locks.ownWindow(id))) return false;
      return openSession(id);
    },
    log,
  });
  subs.push(links, vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration(`${brand.prefix}.conversationLinks`)) links.settingChanged(); }));
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(`${brand.prefix}.openCodeModels`)) for (const c of chats) c.postModels();
  }));

  /* For the badge on a supervisor's message: its language setting (agentTower.chat.supervisorBadgeLanguage), and
     opening the supervisor's conversation. of() and onDidChange() give a conversation's supervisors, for drawing a
     message one of them sent; both work once createStewards() below has run. */
  let supervisorsOf = () => [];
  const supervisorsMoved = new Set();
  const supervisor = {
    badge: () => ({ mode: String(vscode.workspace.getConfiguration(brand.prefix).get('supervisorBadgeLanguage') || 'auto'), ui: vscode.env.language }),
    open: (sessionId, title, from, sourceId) => links.openSession(sessionId, { from, sourceId, onlyOpen: true }),
    of: (id) => supervisorsOf(id),
    onDidChange: (fn) => { supervisorsMoved.add(fn); return { dispose: () => supervisorsMoved.delete(fn) }; },
  };
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(`${brand.prefix}.supervisorBadgeLanguage`)) for (const c of chats) c.postSupervisorBadge();
    if (e.affectsConfiguration(`${brand.prefix}.foldedMessageLines`)) for (const c of chats) c.postFold();
  }));
  const foldLines = () => vscode.workspace.getConfiguration(brand.prefix).get('foldedMessageLines');
  /* Returns what manager.send() does: whether the conversation took the message. */
  const deliverHere = (id, text, extra, how) => {
    const e = manager.get(id);
    if (e) for (const c of chats) if (!c.disposed && c.conversation === e.conversation) c.delivered(text);
    return how ? manager.send(id, text, extra, how) : manager.send(id, text, extra);
  };
  /* Sends the messages a closed window kept (src/host/unsent.js) in their order: the first starts a turn and the rest
     queue behind it, as they did in that window. */
  const resendUnsent = (id, items) => {
    log(`sending ${items.length} message(s) kept for ${id}`);
    for (const m of items) {
      try { deliverHere(id, m.text, m.extra, m.op ? { op: m.op, kept: true } : undefined); } catch (e) { log(`sending a queued message to ${id} failed: ${(e && e.message) || e}`); }
    }
  };
  /* A message sent from the history page of a conversation the Agent Tower background process had, which that process
     let go of before it took the message (src/host/held-page.js later): sent here at once where the conversation is
     open here already, or else kept with the messages a closed window kept (src/host/unsent.js), which its tab sends
     once it opens the conversation (reopened below). */
  const sendLater = (id, text, extra) => {
    if (manager.has(id)) { resendUnsent(id, [{ text, extra: extra || {} }]); return; }
    unsent.save(id, [...unsent.take(id), { text, extra: extra || {} }]);
  };

  /* Shared by the chat tabs. A tab lists files only while @ is being typed, and follows the selection only while it is
     open. The @ list puts first the file editor the selection tracker saw last, which is the one in front while the chat
     tab has the focus. */
  const files = createFileSearch({ vscode, current: () => selection.lastEditor(),
    ignoreGit: () => vscode.workspace.getConfiguration(brand.prefix).get('respectGitIgnore') !== false });
  /* A file made or deleted in the workspace, by VS Code or by another program such as the agent's own tools, is in the
     @ list, or gone from it, at the next search. */
  subs.push(clearOnFileChanges({ vscode, files }));
  const selection = createSelectionTracker({ vscode });
  subs.push(selection);
  /* One IDE context toggle for every chat page; each page that shows it hears a change. */
  const ideContext = createIdeContext({ vscode, memo, section: brand.prefix,
    folders: () => (vscode.workspace.workspaceFolders || []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath) });
  subs.push(ideContext);
  /* Claude Code's trust in a conversation's folder, offered when a command stopped for want of it. The conversation is
     told once it is trusted, after its turn when one runs. The trust is read and written in the Claude Code config of
     the environment the conversation's program runs in, as the engine starts it (engineContext): the window's, with the
     variables set in Claude Code's own extension over it and the channel's over those. */
  const claudeTrustChannels = overOfficialEnv(vscode, createChannels({ vscode, section: brand.prefix, engine: { id: 'claude', label: 'Claude Code' } }));
  const { createClaudeTrust, conversationEnv } = require('./src/host/claude-trust');
  const claudeTrust = createClaudeTrust({
    vscode, log, send: (id, text) => deliverHere(id, text),
    env: (conv) => conversationEnv(conv, claudeTrustChannels.channels, process.env),
    idle: (id) => { const s = manager.snapshot(id); return !s || s.activity !== 'working'; },
    onIdle: (id, fn) => {
      const d = manager.onDidChange((e) => { if (e && e.sessionId === id && manager.snapshot(id) && manager.snapshot(id).activity !== 'working') { d.dispose(); fn(); } });
      return d;
    },
  });

  /* Whether Claude Code trusts a conversation's folder, asked before its program starts as Claude Code's panel asks;
     the answers are this window's (src/host/claude-folder-trust.js). */
  const folderTrust = require('./src/host/claude-folder-trust').createTrustGate({ vscode, log });
  /* How many chat pages this extension host built for each conversation, for the window tests (api.test.pagesMade). */
  const pagesMade = new Map();
  function show(panel, entry) {
    const { ChatPanel } = require('./src/ui/chat-panel');
    const conv = entry.conversation;
    if (conv && conv.id) pagesMade.set(conv.id, (pagesMade.get(conv.id) || 0) + 1);
    /* A Codex conversation's agent map comes from the conversation and its engine, not from OpenCode's /proc scan; its
       sub-agents with a reply nobody has read, from Agent Tower's session list. */
    const subUnread = core && typeof core.unreadOf === 'function' ? {
      of: (ids) => core.unreadOf('codex', ids),
      onDidChange: (fn) => (core.sessionHistory && typeof core.sessionHistory.onDidChange === 'function' ? core.sessionHistory.onDidChange(fn) : { dispose() {} }),
    } : null;
    const codex = require('./src/host/codex-map').codexMap({ conversation: conv, engine: conv.engine === 'codex' ? backend.engine('codex') : null, unread: subUnread });
    const infoOf = (name) => (name ? models.cached(name) || { id: name, providerId: name.includes('/') ? name.split('/')[0] : '', name, contextWindow: 0 } : undefined);
    /* A Codex page's `$` skills, "+" plugins, /status and /feedback (src/host/codex-composer.js). */
    /* /export [file]: the whole conversation as Markdown, every turn of it and not only those the page keeps
       (src/ui/chat-panel.js wholeItems), written to `file` in the conversation's folder, or where the save dialog says. */
    /* Without a file, Copy to clipboard or Save to file, as Claude Code's Export session asks; a file that is there is
       replaced only once that is confirmed. */
    const exportConversation = async (file) => {
      const title = String(chat.state.title || '').trim() || 'Conversation';
      const { items } = await chat.wholeItems();
      const md = `# ${title}\n\n${PAGE.conversationMarkdown(items, agentWords.exportAgent(conv.engine))}\n`;
      let target = exportPath(file, instructionsFolder());
      if (target && fs.existsSync(target)) {
        const ok = await vscode.window.showWarningMessage(`${path.basename(target)} already exists. Replace it?`, { modal: true }, 'Replace');
        if (ok !== 'Replace') return false;
      }
      if (!target) {
        const how = await vscode.window.showQuickPick([{ label: 'Copy to clipboard', id: 'copy' }, { label: 'Save to file', id: 'file' }], { title: 'Export conversation' });
        if (!how) return false;
        if (how.id === 'copy') {
          await vscode.env.clipboard.writeText(md);
          chat.post({ type: 'note', text: 'Copied this conversation to the clipboard.', level: 'success' });
          return true;
        }
        const name = `${title.replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 80) || 'conversation'}.md`;
        const picked = await vscode.window.showSaveDialog({ defaultUri: vscode.Uri.file(path.join(instructionsFolder() || os.homedir(), name)), filters: { Markdown: ['md'] } });
        if (!picked) return false;
        target = picked.fsPath;
      }
      try {
        await vscode.workspace.fs.writeFile(vscode.Uri.file(target), Buffer.from(md, 'utf8'));
      } catch (e) { fail('The conversation could not be saved', e); return false; }
      chat.post({ type: 'note', text: `Saved this conversation to ${target}.`, level: 'success' });
      return true;
    };
    /* /instructions: the folder the conversation works in, else the window's first. */
    const instructionsFolder = () => conv.cwd || folderPaths()[0] || '';
    /* An OpenCode conversation's /export and its command menu's Export session open the page's dialog, as a Claude Code
       page's do, with the text written from every turn (src/host/session-export.js). */
    const ocExport = conv.engine === 'opencode' ? require('./src/host/session-export').createSessionExport({ vscode,
      post: (m) => chat.post(m), folder: instructionsFolder, title: () => String(chat.state.title || '').trim(), wholeItems: () => chat.wholeItems(),
      note: (text, level) => chat.post({ type: 'note', text, ...(level ? { level } : {}) }), log }) : null;
    const openInstructions = (file) => openInstructionsFile(vscode, file).catch((e) => fail('The instructions file could not be opened', e));
    /* Its model pill names the model /persistent puts it on at once (onModel), as after a pick in its model menu. */
    const cxComposer = conv.engine === 'codex' ? createCodexComposer({ conversation: conv, engine: () => backend.engine('codex'), post: (m) => chat.post(m), vscode, log,
      onModel: () => chat.showModel(conv.getModel()),
      undo: codexUndo.createCodexUndo({ id: entry.id, backend, post: (m) => chat.post(m), log }), onCommands: () => chat.postCommands(), memo,
      /* What Up goes through on its page while the conversation has no message of its own (src/host/prompt-recall.js). */
      prompts: () => recall.list('codex', conv.cwd) }) : null;
    /* This conversation's message box as Codex's panel has it: the focus of Ctrl+N and the Enter behavior, and in a
       tab, before the first message, Codex's sign-in page while Codex wants one (src/host/codex-cmds.js). */
    if (cxComposer) codexCmds.page(cxComposer, { panel, post: (m) => chat.post(m), waiting: () => typeof conv.standsBy === 'function' && conv.standsBy() === true });
    /* Its log's conversation detail mode, Retry under a turn a busy server failed, and its plans in the page's plan tab (src/host/codex-timeline.js). */
    if (cxComposer) require('./src/host/codex-timeline').detailPage(cxComposer, { vscode, post: (m) => chat.post(m), conversation: conv, planTab: () => chat.planTab() });
    /* A new chat from a safer suggestion after a request Codex refused (src/host/codex-timeline.js recoursePage). */
    if (cxComposer) require('./src/host/codex-timeline').recoursePage(cxComposer, { vscode, post: (m) => chat.post(m), recourse: recourseFrom(entry.id), log });
    /* The answers to the model's questions in a reply, sent at once (src/host/codex-ask.js). */
    if (cxComposer) require('./src/host/codex-ask').answerPage(cxComposer, { conversation: conv, post: (m) => chat.post(m), log });
    /* A Claude Code page's session changes, prompt cache, /status, /sandbox, /skills and /plugin dialogs and auto mode
       cards (src/host/claude-extras.js). */
    const clExtras = conv.engine === 'claude' ? require('./src/host/claude-extras').createClaudeExtras({ vscode, conversation: conv,
      engine: () => backend.engine('claude'), post: (m) => chat.post(m), title: () => chat.state.title, active: () => panel.active === true, log,
      addMcpServer: (o) => claudeMcpAdd.add(o),
      /* While its sign-in page covers the conversation, Ctrl+F is VS Code's (src/host/find-bar-tab.js). */
      onSignIn: () => noteRename(),
      /* The page takes its commands again when the command menu's Switch account and Sign out come or go. */
      onCommands: () => chat.postCommands(),
      /* /plan <description> and the words a command hands to the program go out as this tab's message box sends one. */
      send: (text) => deliverHere(entry.id, text), passesWords: true,
      /* Export session from every turn, where the program cannot write it (src/ui/chat-panel.js wholeItems). */
      wholeItems: () => chat.wholeItems(), hasRows: () => chat.hasRows() }) : null;
    /* Its Claude in Chrome beside them: /chrome, the dialog's data and changes, and the offer to install the extension
       (src/host/claude-chrome.js). */
    if (clExtras) require('./src/host/claude-chrome').addChrome(clExtras, { vscode, conversation: conv, post: (m) => chat.post(m), log, memo });
    /* An OpenCode page's /permissions, /mcp, /skills and /instructions, read from what OpenCode keeps on disk when one
       runs (src/host/opencode-store.js); the first three on OpenCode 2, which reads them in a private server. */
    const ocStore = conv.engine === 'opencode' ? require('./src/host/opencode-store').createOpenCodeStore({ vscode, backend, cwd: () => instructionsFolder(),
      twoHere: () => backend.canRename(entry.id) === true, log, fail, note: (text, level) => chat.post({ type: 'note', text, ...(level ? { level } : {}) }) }) : null;
    /* An OpenCode page's Review changes, read only when the user opens them (src/host/opencode-changes.js). */
    const ocChanges = conv.engine === 'opencode' ? require('./src/host/opencode-changes').createOpenCodeChanges({ vscode, conversation: conv, id: entry.id,
      post: (m) => chat.post(m), title: () => chat.state.title, hasTurns: () => chat.hasRows(), log }) : null;
    if (ocChanges) panel.onDidDispose(() => ocChanges.dispose());
    /* An OpenCode page's Recent models: the model and effort picked on it, kept for every OpenCode conversation. */
    const ocRecent = conv.engine === 'opencode' ? createRecentPicks({ memo, conversation: conv, post: (m) => chat.post(m), log }) : null;
    /* What the page is given once it is made (adopt or replay, below): another page's view of the conversation, else its
       saved history. With messages in it, the page is built for them. */
    const twinFirst = [...chats].find((c) => !c.disposed && c.conversation === conv);
    /* The events kept for the first page count too: a conversation whose messages all came while the window reloaded has
       none in its saved history. */
    const lateFirst = !twinFirst && typeof conv.seeLate === 'function' ? conv.seeLate() : [];
    const opensOnMessages = twinFirst ? twinFirst.hasRows() : hasMessages(conv.saved) || (lateFirst.length > 0 && hasMessages(historyFor(lateFirst)));
    /* The folder its worktree bar is asked for (worktreeOf below): when it is not the workspace's, the conversation may
       be in a worktree, and the page holds its log back until git has said. */
    const barFolder = (conv.engine === 'claude' && claudeFolderNow(entry.id, conv.cwd)) || conv.cwd;
    /* The new conversation this page asked for (/new, a Codex page's new chat) while it is
       being started. Asked for again meanwhile, as by a double click, it starts no second one, which would open in
       front of the first and leave the first empty: the page gets the first. Once it has started, New starts another.
       Not in newConversationId, which a supervisor asking for several new conversations at once calls once for each. */
    let newFromPage = null;
    /* The conversation's key as a scheduled task's target names it, for the tasks that send to it. */
    const taskKey = scheduledPage.keyOf(conv.engine, entry.id);
    const chat = new ChatPanel({
      panel,
      extensionUri: context.extensionUri,
      conversation: conv,
      answerMarks,
      /* The title its opening block shows (src/ui/opening-splash.js): the one the window knows, the conversation's own
         where the window knows none. */
      openingTitle: () => { const snap = manager.snapshot(entry.id); return openingLook(entry.id).title || (snap && snap.named ? plainTitle(snap.title || '') : ''); },
      opensOnMessages,
      worktreeMaybe: outsideFolder(barFolder),
      trustGate: conv.engine === 'claude' ? folderTrust : null,
      commandsStore,
      peerOrder,
      recent: () => recentConversations(conv.id),
      /* A Claude Code conversation's bar follows it into the worktree it entered with EnterWorktree, as the panel's does:
         the folder its transcript's last message was written in, else the one it started in. */
      worktreeOf: (cwd) => worktreeOf((conv.engine === 'claude' && claudeFolderNow(entry.id, cwd)) || cwd),
      /* In the sidebar, the page opens a conversation it lists there, as its home page and Claude Code's sidebar do; a
         tab's page with nothing in it yet hands its tab to the conversation picked (openRecentHere). */
      openRecent: (id) => (panel.inSidebar === true ? openSession(id, 'sidebar') : openRecentHere(entry.id, id, chat)),
      /* The sidebar's page in its empty view: its program waits for the user (src/host/chat-sidebar.js standby). */
      waitToStart: typeof panel.waitsToStart === 'function' ? () => panel.waitsToStart() : undefined,
      /* A Codex one has no thread: its first message starts a conversation in its place (startFromStandby). */
      startAnew: conv.engine === 'codex' ? (m) => startFromStandby(entry.id, m) : undefined,
      /* Its whole history for an export, as Codex's engine reads one without loading it: the turns its page has not read
         are left to the page's Show older messages. */
      wholeHistory: conv.engine === 'codex' ? () => {
        const e = backend.engine('codex');
        return e && typeof e.readHistory === 'function' ? e.readHistory(conv.id) : Promise.resolve([]);
      } : undefined,
      /* The agent's model list changed under this tab: its other tabs list the models again too. A conversation that
         lists its own (a Codex one, its channel's) says so itself, and the others keep theirs. */
      modelsChanged: () => {
        if (typeof conv.listModels === 'function') return;
        for (const c of chats) if (c !== chat && !c.disposed && c.conversation && c.conversation.engine === conv.engine) c.reloadModels();
      },
      /* Slash commands the host runs for this tab. */
      pageCommands: () => {
        const engine = conv.engine;
        const codex = engine === 'codex';
        /* A Codex conversation's /new and /goal are worded as Codex's own, and it has no /archive, which Codex's own page
           does not have either: Codex's Archive is in its header. Its /rename is the Claude Code panel's, in that panel's
           words (the sidebar's one that waits for its first message names the conversation that message starts,
           nameStandby), save on a sub-agent's page, whose header has no Rename either (media/codex-chrome.js). */
        const child = codex && typeof conv.parent === 'function' && !!conv.parent();
        const list = [{ name: 'new', description: codex ? 'Start a blank chat in the same workspace' : agentWords.newConversation(engine), icon: 'add' },
          { name: 'history', description: 'Open another conversation of this folder', icon: 'history' }];
        if (!child && canRenameHere(entry.id)) list.push({ name: 'rename', description: codex ? 'Rename the current conversation' : 'Rename this conversation', icon: 'edit' });
        /* As the Claude Code panel words its /fork; the words typed after it wait in the copy's box. Not on a Codex page that
           waits for its first message, which has no thread to branch: Codex's new chat page has no Branch chat. */
        let waiting = false;
        try { waiting = codex && typeof conv.standsBy === 'function' && conv.standsBy() === true; } catch (_) { waiting = false; }
        if (!waiting && backend.canFork(entry.id)) list.push({ name: 'fork', description: 'Continue this session in a copy of it', icon: 'repo-forked', args: true });
        if (!codex && archiving.canArchive(core)) list.push({ name: 'archive', description: 'Archive this conversation in the conversation list', icon: 'archive' });
        /* `args`: what is typed after /goal is the objective. */
        if (codex) list.push({ name: 'goal', description: 'Set a goal to keep pursuing', icon: 'target', args: true });
        if (engine === 'opencode' && !(ocStore && ocStore.runs('mcp'))) list.push({ name: 'mcp', description: "List OpenCode's MCP servers", icon: 'server' });
        /* Show MCP Servers is not in the Command Palette, so an Antigravity page reaches it through its own /mcp. */
        if (engine === 'antigravity') list.push({ name: 'mcp', description: "List Antigravity's MCP servers", icon: 'server' });
        /* A new session of the agent's own program in a terminal, not this conversation (terminalHere); a Claude Code
           conversation's is its part's (src/host/claude-extras.js). Its description is the menu row's tooltip. */
        if (engine === 'opencode' || codex) list.push({ name: 'terminal', description: TERMINAL_HOVER[engine], icon: 'terminal' });
        /* Claude Code's Clear session, in place of the program's /clear, which a chat page does not run. */
        /* /reset finds it too, as the program's /clear is also named. */
        if (engine === 'claude') list.push({ name: 'clear', description: 'Start a new session', icon: 'clear-all', over: true, aliases: ['reset'] });
        if (cxComposer) {
          /* While Persistent mode stands for Goal, the row says so and /goal with no words puts it on, as in Codex's
             composer (src/host/codex-composer.js goalCommand); /goal <objective> still sets the goal. */
          const goal = list.find((c) => c.name === 'goal');
          if (goal) Object.assign(goal, cxComposer.goalCommand());
          list.push(...cxComposer.pageCommands(), { name: 'mcp', description: 'Show MCP server status', icon: 'server' },
            { name: 'settings', description: 'Open Codex Settings: MCP servers, hooks, plugins, instructions and memories', icon: 'settings-gear' });
        }
        /* As Claude Code's panel opens its instructions, its settings and its help (src/host/page-entries.js); a Claude
           Code conversation's /instructions, /hooks, /permissions and /memory open its dialogs (src/host/claude-extras.js). */
        if (instructionsFile(engine, instructionsFolder()) && !(clExtras && clExtras.runs('instructions')) && !(ocStore && ocStore.runs('instructions'))) {
          list.push({ name: 'instructions', description: `Open this folder's ${agentWords.instructionsName(engine)}, made empty if there is none`, icon: 'book' });
        }
        if (clExtras) list.push(...clExtras.pageCommands());
        if (ocStore) list.push(...ocStore.pageCommands());
        /* Every agent's page opens this extension's settings, as the Claude Code panel's Settings section does, in the
           panel's words but on a Codex page. */
        list.push({ name: 'extension-settings', description: engine === 'codex' ? "Open Agent Tower's settings" : 'Open extension settings', icon: 'gear' });
        list.push({ name: 'docs', description: "Open Agent Tower's help", icon: 'question' },
          /* `over`: Claude Code's own are commands of its terminal (src/host/transcript.js). */
          { name: 'copy', description: 'Copy the last response to clipboard (/copy 2 for the one before)', icon: 'copy', args: true, over: true },
          { name: 'export', description: engine === 'opencode' ? 'Copy the session as Markdown or save it to a file'
            : 'Save this conversation as Markdown, to the file named after it or one you pick', icon: 'save', args: true, over: true });
        return list;
      },
      runPageCommand: (name, text) => {
        if (name === 'new') {
          if (!newFromPage) newFromPage = newConversationId({ engine: conv.engine, waits: true, user: true }).finally(() => { newFromPage = null; });
          return newFromPage;
        }
        /* The history list above the message box, which the history button also opens and closes; without the
           session list's rows, the Command Palette's Open Conversation. */
        if (name === 'history') return history.available() ? history.show(panel.webview, { at: 'bottom', toggle: true }) : pickConversation();
        /* With words, from the title button of a Claude Code conversation's header (media/claude-page-head.js): the new
           title, with no box to ask for it. */
        if (name === 'rename') return vscode.commands.executeCommand(`${brand.prefix}.renameConversation`, entry.id, typeof text === 'string' ? text : undefined);
        /* As Claude Code's panel forks in its sidebar: the copy takes the sidebar's place there, not a tab of its own. */
        if (name === 'fork') return forkWithWords(entry.id, typeof text === 'string' ? text : '', panel.inSidebar === true && conv.engine !== 'codex' ? 'sidebar' : 'tab');
        if (name === 'archive') return vscode.commands.executeCommand(`${brand.prefix}.archiveConversation`, entry.id);
        if (name === 'goal') return vscode.commands.executeCommand(`${brand.prefix}.setGoal`, entry.id, typeof text === 'string' ? text : '');
        if (ocStore && ocStore.runs(name)) return ocStore.run(name);
        if (name === 'mcp') return showMcp(entry.id);
        if (name === 'clear' && conv.engine === 'claude') return claudeClear.clear(conv, panel, text);
        if (cxComposer && cxComposer.runs(name)) return cxComposer.run(name);
        if (clExtras && clExtras.runs(name)) return clExtras.run(name, text);
        if (name === 'terminal' && conv.engine !== 'claude') return terminalHere(conv);
        /* Codex Settings, at the section the page names (a plugin a message names opens Plugins). */
        if (cxComposer && name === 'settings') return vscode.commands.executeCommand(`${brand.prefix}.openCodexSettings`, { sessionId: entry.id, ...(text === 'plugins' ? { section: 'plugins' } : {}) });
        if (name === 'instructions') return openInstructions(instructionsFile(conv.engine, instructionsFolder()));
        if (name === 'extension-settings') return vscode.commands.executeCommand('workbench.action.openSettings', `@ext:${context.extension ? context.extension.id : 'xnervwang.agent-tower'}`);
        if (name === 'docs') return vscode.env.openExternal(vscode.Uri.parse(DOCS_URL));
        /* As Claude Code's /copy: a Claude Code conversation counts its reply texts one by one, the others each turn's.
           A Codex conversation gets a grey line saying what was copied, as Claude Code's panel leaves one; the other
           pages show it as a note. */
        if (name === 'copy') {
          const pick = copyPick(chat.state.items, text, { perMessage: conv.engine === 'claude' });
          const say = (said) => (conv.engine === 'codex' ? chat.noteLine(said) : chat.post({ type: 'note', text: said }));
          if (pick.text === undefined) { say(pick.notice); return false; }
          /* A Claude Code conversation logs each copy instead, in a line of its own (copiedLine). */
          const said = () => (conv.engine === 'claude' ? chat.dispatch(copiedLine(pick.notice)) : say(pick.notice));
          return Promise.resolve(vscode.env.clipboard.writeText(pick.text)).then(() => { said(); return true; });
        }
        if (name === 'export' && ocExport) return ocExport.open(text);
        if (name === 'export') return exportConversation(typeof text === 'string' ? text : '');
        return undefined;
      },
      /* The models of the conversation's own when it lists them (a Codex one, those of the channel it is on, which may
         differ from channel to channel), else the window's of its agent. */
      listModels: () => (typeof conv.listModels === 'function' ? Promise.resolve(conv.listModels()).then((l) => (Array.isArray(l) ? l : [])) : models.list())
        .then((l) => l.filter((m) => engineOfModel(m) === conv.engine)),
      /* Why this conversation's engine could not list its models, when its last listing failed. */
      modelsError: () => backend.modelErrors().then((e) => String(e[conv.engine] || '')),
      visibleModels: (list, current) => visibleModels(list, String(vscode.workspace.getConfiguration(brand.prefix).get('openCodeModels') || 'auto'), current),
      /* A denial goes as it is, with the words it carries: Deny, and an answer given with words (`opts.message`), which
         the panel gives with a denial alone, such as a Codex request's decline or cancel. Any other answer saves the
         edits first and passes on only what an allow takes (allowExtras). */
      respond: (requestId, decision, opts) => (decision === 'deny' || (!!opts && typeof opts.message === 'string') ? conv.respond(requestId, decision, opts)
        : saveEdited().then(() => { const extras = allowExtras(opts); return extras ? conv.respond(requestId, decision, extras) : conv.respond(requestId, decision); })),
      beforeSend: saveEdited,
      history: conv.saved ? conv.saved.records : [],
      /* Earlier turns a tab loaded are kept, for the conversation's tabs opened later in this window. */
      onEarlier: (older, before) => { conv.saved = keepEarlier(conv.saved, older, before); },
      reloadHistory: async () => { conv.saved = historyFor(await conv.reload()); return conv.saved.events; },
      model: conv.model || infoOf(conv.modelName),
      modelInfo: (providerId, modelId) => models.cached(providerId ? `${providerId}/${modelId}` : modelId) || models.cached(modelId),
      findFiles: (vscode.workspace.workspaceFolders || []).some((f) => f.uri.scheme === 'file') ? (query, how) => files.search(query, undefined, how) : undefined,
      /* folderPaths is defined further down this function; a drop comes only once the page has loaded. */
      addFiles: (paths, o = {}) => mentions.refsOfFiles(paths.map((p) => vscode.Uri.file(p).fsPath), { folders: folderPaths(), more: o.more, max: o.max }),
      selection,
      onPage: () => { pageHeardAt = Date.now(); },
      onTimeZone: (zone) => {
        if (zone === timeZone) return;
        timeZone = zone;
        if (memo) Promise.resolve(memo.update(ZONE_KEY, zone)).catch(() => {});
        writeZone(zone);
      },
      rewind: backend.canRewind(entry.id) ? (target, how) => rewindTo(entry.id, chat, target, how) : undefined,
      userMessages: () => backend.userMessages(entry.id),
      info: () => infoRows(entry.id),
      sound,
      view,
      marks: bookmarks,
      loadImage: (src, o) => loadImage(src, o),
      replyImages,
      /* OpenCode's sign-in to a model provider, which only an OpenCode conversation's model list offers. */
      connectProvider: conv.engine === 'opencode' ? () => connectProvider() : undefined,
      composer: composerSettings,
      towerTip,
      permissionMode: {
        get: () => autoEdit.get(entry.id),
        set: (on) => autoEdit.set(entry.id, on),
        /* runsUnasked is defined further down this function; a panel restored before that line runs reads false. */
        bypassed: () => { try { return runsUnasked(); } catch (_) { return false; } },
        onDidChange: (fn) => {
          const mine = autoEdit.onDidChange((id) => { if (id === entry.id) fn(); });
          const config = vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('agentTower.chat.opencode')) fn(); });
          return { dispose: () => { mine.dispose(); config.dispose(); } };
        },
      },
      forkFrom: backend.canForkBefore(entry.id) ? (target) => forkFromMessage(entry.id, target, chat) : undefined,
      /* Codex's Branch in new chat: the copy through a reply's turn, named as Codex's panel names it. */
      branch: typeof conv.forkThrough === 'function' ? (turnId) => branchThrough(entry.id, conv, turnId) : undefined,
      ideContext,
      codexComposer: cxComposer || undefined,
      claudeExtras: clExtras || undefined,
      /* What Up goes through after the conversation's own messages on a Claude Code or OpenCode page. */
      promptHistory: ['claude', 'opencode'].includes(conv.engine) ? () => recall.list(conv.engine, conv.cwd) : undefined,
      ocChanges: ocChanges || undefined,
      recentPicks: ocRecent || undefined,
      /* A model or effort the user picked on the page: the last one used, where Agent Tower keeps it (pagePicked). */
      modelPicked: (id) => pagePicked(conv, { model: id }),
      effortPicked: (value) => pagePicked(conv, { effort: value }),
      setNewDefault: startChoice.SETTINGS[conv.engine] ? () => setNewDefault(conv, chat) : undefined,
      /* What the settings of the agent's new conversations fix, which the model menu says over that row, and opening them
         from it. */
      newFixed: startChoice.SETTINGS[conv.engine] ? () => newSettings.fixedOf(vscode, conv.engine) : undefined,
      openNewFixed: startChoice.SETTINGS[conv.engine] ? () => newSettings.openFixed(vscode, conv.engine) : undefined,
      sessionExport: ocExport || undefined,
      detached: codex ? codex.detached : detaching.supported() ? () => detachedOf(entry.id) : undefined,
      recheck: false,
      onDetached: (count) => { manager.setDetached(entry.id, count); if (!codex) scanner.noted(entry.id, count); },
      snapshot: () => { const s = manager.snapshot(entry.id); return s && planAsks.asks(s) ? { ...s, asks: true } : s; },
      stop: codex ? codex.stop && ((work) => stopCodexWork(entry.id, codex, work))
        : (work) => (work.stop === 'engine' ? stopEngineWork(entry.id, conv, work) : detaching.supported() ? stopWork(entry.id, work)
          : { ok: false, said: 'This cannot be stopped from here.' }),
      signals: !codex && detaching.supported(),
      mapExtras: codex ? codex.mapExtras : conv.engine === 'opencode' ? openCodeMap(entry.id) : undefined,
      schedules: scheduledPage.mapPart(core && core.scheduledTasks, taskKey),
      /* What links the conversation to others, for the page's agent map view (src/ui/chat-panel.js postLinks). */
      depGraph: core && core.depGraph && typeof core.depGraph.of === 'function' ? core.depGraph : undefined,
      readRange: (file, from, to) => {
        const doc = (vscode.workspace.textDocuments || []).find((d) => d.uri.scheme === 'file' && d.uri.fsPath === file);
        return mentions.rangeText(file, from, to, { open: doc ? doc.getText() : null });
      },
      links,
      supervisor,
      foldLines,
      engineRestart,
      planBar: {
        summary: () => planBar.summaryOf(entry.id),
        onDidChange: (fn) => planBar.follow(entry.id, fn),
        open: (part, row) => planBar.open(entry.id, part, row),
        openConversation: (target) => planBar.openConversation(target),
      },
      log,
      vscode,
    });
    chats.add(chat);
    /* The conversation's gate for the turns Agent Tower starts in it, while a page of it is open here. */
    if (conv.engine === 'opencode') { const turns = idleTurns.open(conv); panel.onDidDispose(() => turns.release()); }
    const keptDraft = followDrafts({ chat, panel, record: draftRecord, chats });
    for (const wake of [...pageWaiters]) wake(chat);
    /* While an OpenCode program outside Agent Tower writes the conversation, its page is held (followOutside). */
    const offOutside = conv.engine === 'opencode' ? followOutside(entry.id, conv, chat) : null;
    if (offOutside) panel.onDidDispose(() => offOutside());
    links.settingChanged();
    /* A tab VS Code brings back gets its page after the tab came forward: the context keys of the tab in front now know
       its page. */
    noteRename();
    /* Why the settings' model or effort, or the model used last, was passed over as it started (newConversationId), on
       its first page. */
    const startSaid = startNotes.get(entry.id);
    if (startSaid) { startNotes.delete(entry.id); for (const t of startSaid) chat.noteLine(t); }
    /* A Codex page says so while a message to its conversation, the window's or one sent from its own box, waits for the
       window's first setup of the work plan plugin (src/host/codex-turn-gate.js), and asks over its message box to
       trust the hooks once a turn is about to run them (src/host/codex-trust-ask.js). */
    if (cxComposer) {
      panel.onDidDispose(codexTrustWait.page(conv, { post: (m) => chat.post(m), webview: panel.webview }));
      panel.onDidDispose(require('./src/host/codex-trust-ask').page(codexPlan, { post: (m) => chat.post(m), webview: panel.webview }));
    }
    /* Every chat page asks over its message box which features may add to the agent's context, once the first message
       sent from any chat page of the window puts the ask up (src/host/token-ask.js, src/token-choice.js pageAsk). */
    panel.onDidDispose(require('./src/host/token-ask').page(core && core.tokenAsk, { post: (m) => chat.post(m), webview: panel.webview, raises: () => tokenAskOn }));
    /* Every chat page, of any agent, in a tab or the side bar, is one that can put up the core's notifications of the
       operating system while no VS Code window has the focus (src/system-notices.js); VS Code keeps a hidden one
       alive (src/host/trust-gate.js). */
    if (core && core.systemNotices && typeof core.systemNotices.link === 'function') {
      panel.onDidDispose(core.systemNotices.link({ post: (m) => chat.post(m), webview: panel.webview,
        from: `${panel.inSidebar === true ? 'the side bar' : 'a tab'} of ${conv.engine || 'a'} chat` }));
    }
    /* Every chat page shows the scheduled tasks that send their prompt to its conversation: whether its agent map has
       their section, and a card over the message box for each a model made or changed (src/host/scheduled-page.js). */
    panel.onDidDispose(scheduledPage.page(core && core.scheduledTasks, { key: taskKey, post: (m) => chat.post(m), webview: panel.webview }));
    /* Every chat page says at its top while its conversation is open in more than one process at once, as its row in
       the session list counts them (src/host/processes-line.js). */
    panel.onDidDispose(require('./src/host/processes-line').page(core, { sourceId: engineRegistry.sourceIdOf(conv.engine), sessionId: entry.id,
      post: (m) => chat.post(m), webview: panel.webview }));
    /* The menus' Undo and Redo are carried out on the page the focus is in (src/host/menu-undo.js). */
    panel.onDidDispose(menuUndo.page({ post: (m) => chat.post(m), panel }));
    /* What a rewind can take back, which the page's offers follow (Rewind code to here and the like). */
    if (backend.canRewind(entry.id)) backend.rewindModes(entry.id).then((modes) => { if (!chat.disposed) chat.setRewindModes(modes); }, () => {});
    /* A Codex page has the rows while its list is closed too: its header's Recent chats counts the conversations in
       progress from them (media/codex-chrome.js). */
    const historyPage = history.attach(panel.webview, { where: () => (panel.inSidebar === true ? 'sidebar' : 'tab'), self: () => entry.id, always: conv.engine === 'codex' });
    /* In the sidebar, whether its list is open names the view's history button (Hide Session History). */
    const sideHistory = panel.inSidebar === true && typeof sidebar.noteHistory === 'function' ? panel.webview.onDidReceiveMessage((m) => { if (sidebar.isSidebar(panel)) sidebar.noteHistory(m); }) : null;
    /* The chat tab in front is the one the editor's commands add to. */
    const noteFront = () => { if (panel.active) { frontId = entry.id; otherChatLast(false); noteAddTarget(); } };
    noteFront();
    const offFront = panel.onDidChangeViewState(noteFront);
    /* The page holds the keyboard from its focus to its blur (src/host/page-keys.js). Taking it, it is the chat used
       last, which Claude Code's panel then gives way to. Every agent's page, the sidebar's too, is then the one the
       editor's commands add to and the one Cmd+Esc from the editor returns to, as Claude Code's panel returns to the
       chat it was used in last. */
    const offKeys = panel.webview.onDidReceiveMessage((m) => {
      if (!m || (m.type !== 'pageFocused' && m.type !== 'pageBlurred')) return;
      if (m.type === 'pageBlurred') { pageKeys.left(chat); return; }
      pageKeys.took(chat);
      otherChatLast(false);
      frontId = entry.id;
      noteAddTarget();
    });
    panel.onDidDispose(() => { offKeys.dispose(); pageKeys.left(chat); });
    /* A chat tab coming forward puts the sidebar behind it, and a page taking the focus puts its own in front
       (src/host/chat-sidebar.js aheadOne()). */
    {
      const tell = (fn) => { try { fn(); } catch (_) { /* no sidebar yet */ } };
      const tabAhead = () => { if (panel.inSidebar !== true && panel.active) tell(() => sidebar.tabInFront()); };
      const offAhead = [panel.onDidChangeViewState(tabAhead),
        panel.webview.onDidReceiveMessage((m) => { if (m && m.type === 'pageFocused') tell(() => sidebar.pageFocused(panel)); })];
      tabAhead();
      panel.onDidDispose(() => { for (const d of offAhead) d.dispose(); });
    }
    const draft = drafts.get(entry.id);
    const pastes = restoredPastes.get(entry.id);
    if (draft || pastes) { drafts.delete(entry.id); restoredPastes.delete(entry.id); chat.compose({ draft: draft || '', ...(pastes ? { pastes } : {}) }); }
    /* Another page of this conversation has the turns this window ran since it opened, which conv.saved lacks. */
    const twin = [...chats].find((c) => c !== chat && !c.disposed && c.conversation === conv);
    /* The events that came between the conversation's history and this page, which keepLate() kept for the first one. */
    const late = typeof conv.takeLate === 'function' ? conv.takeLate() : [];
    if (twin) chat.adopt(twin.state, twin.events, twin.olderHeld);
    else chat.replay([...((conv.saved && conv.saved.events) || []), ...late], conv.model || infoOf(conv.modelName));
    /* Shows the model a turn runs on (turnStart.modelId) and, after the model's first call, the context window
       OpenCode has learned for it. */
    const follow = (name) => {
      const m = infoOf(name);
      const at = chat.state && chat.state.model;
      if (m && (!at || at.id !== m.id || (m.contextWindow && at.contextWindow !== m.contextWindow))) chat.dispatch({ type: 'ui.model', model: m });
    };
    /* A Claude Code command that stopped because Claude Code has not trusted the folder offers that trust
       (src/host/claude-trust.js). Only what happens from now on: a tab opening on an earlier failure does not ask. */
    const listenedAt = Date.now();
    const off = conv.on((ev) => {
      if (ev && ev.type === 'turnStart' && typeof ev.modelId === 'string' && ev.modelId) follow(ev.modelId);
      if (ev && ev.type === 'turnEnd') models.list().then(() => follow(conv.modelName), () => {});
      if (conv.engine === 'claude' && ev && ev.type === 'toolResult' && !(Number(ev.at) > 0 && Number(ev.at) < listenedAt)) {
        claudeTrust.heard(entry.id, ev, String(conv.cwd || (manager.snapshot(entry.id) || {}).cwd || ''), conv).catch((e) => log(`Claude Code trust: ${e.message}`));
      }
    });
    /* The draft a page keeps as it closes; also one its page sends once its panel is gone, where its webview stays, as
       the sidebar's does when it goes to another conversation (src/host/kept-drafts.js followDrafts). */
    const keepDraft = (text) => keepClosedDraft({ chat, chats, drafts, engine: conv.engine, text });
    panel.onDidDispose(() => { off(); offFront.dispose(); historyPage.dispose(); if (sideHistory) sideHistory.dispose(); keptDraft.close(keepDraft(), keepDraft);
      chats.delete(chat); noteAddTarget(); noteRename(); links.settingChanged(); if (cxComposer) cxComposer.dispose(); if (clExtras) clExtras.dispose(); if (ocRecent) ocRecent.dispose(); });
    return chat;
  }

  /* A tab's page for a conversation another program has open: its history, drawn as a chat page is, with nothing to
     send it. */
  const showHeld = createHeldPage({
    backend,
    folderOf: (id) => folders.get(id) || '',
    makePanel: (opts) => new (require('./src/ui/chat-panel').ChatPanel)({
      /* A page that stands for its conversation as an open one's does (src/host/resume-failed.js surfaceOf). */
      ...(opts.asOpen === true ? { ideContext, sound, info: () => infoRows(opts.conversation.id) } : {}),
      openingTitle: () => openingLook(opts.conversation && opts.conversation.id).title,
      ...opts,
      extensionUri: context.extensionUri,
      loadImage: (src, o) => loadImage(src, o),
      replyImages,
      readRange: (file, from, to) => {
        const doc = (vscode.workspace.textDocuments || []).find((d) => d.uri.scheme === 'file' && d.uri.fsPath === file);
        return mentions.rangeText(file, from, to, { open: doc ? doc.getText() : null });
      },
      links,
      supervisor,
      foldLines,
      view,
      marks: bookmarks,
      log,
      vscode,
    }),
    log,
  });

  /* The message box settings that every chat page uses. */
  const cfg = () => vscode.workspace.getConfiguration(brand.prefix);
  /* agentTower.chat.replyImages: whether the pages draw a reply's images; a change redraws them on every page. */
  const replyImages = () => cfg().get('replyImages') !== false;
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(`${brand.prefix}.replyImages`)) for (const c of chats) if (!c.disposed) c.postCaps();
  }));
  /* With the timing of the keys typed into the box (src/host/typing-delay.js), and how a reply being written is drawn
     (agentTower.chat.replyStreaming, media/chat.js heldReply). */
  const composerSettings = () => ({ ...require('./src/host/typing-delay').settingsOf(cfg()), ctrlEnter: cfg().get('useCtrlEnterToSend') === true, ctrlJ: cfg().get('ctrlJInsertsNewline') !== false, escapeStops: cfg().get('escapeStops') !== false,
    contextThreshold: Math.max(0, Math.min(100, Number(cfg().get('contextUsageThreshold')) || 0)), attachFile: cfg().get('attachOpenFile') !== false,
    attachSelection: cfg().get('attachSelection') !== false, replyStreaming: cfg().get('replyStreaming'), hideOnboarding: cfg().get('hideOnboarding') === true });
  /* The day's Agent Tower tip on the empty pages (src/host/tower-tip.js), which goes to the pages with the box's
     settings when a setting it reads changes. */
  /* The extension's own version: this context's folder is chat/, and its extension is the whole package. */
  let extensionVersion = '';
  try { extensionVersion = context.extension && context.extension.packageJSON ? String(context.extension.packageJSON.version || '') : ''; } catch (_) { extensionVersion = ''; }
  const towerTip = require('./src/host/tower-tip').create({ vscode, memo: context.globalState, version: extensionVersion });
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (towerTip.affects(e)) for (const c of chats) if (!c.disposed) c.settingsChanged();
  }));
  /* What the settings of new conversations fix goes to the pages' model menus (new-settings.js fixedOf). */
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (newSettings.affects(e)) for (const c of chats) if (!c.disposed) c.newSettingsChanged();
  }));
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (['useCtrlEnterToSend', 'ctrlJInsertsNewline', 'escapeStops', 'contextUsageThreshold', 'attachOpenFile', 'attachSelection', 'hideOnboarding', 'replyStreaming', 'codex.followUpQueueMode'].some((k) => e.affectsConfiguration(`${brand.prefix}.${k}`))) for (const c of chats) c.settingsChanged();
  }));
  /* The timing of the keys typed into the box goes to the pages with the box's settings. */
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (['typingDelay', 'typingDelayLogAbove'].some((k) => e.affectsConfiguration(`${brand.prefix}.${k}`))) for (const c of chats) c.settingsChanged();
  }));

  /* The chat tab that was active last, and whether the Claude Code panel became active after it. */
  let frontId = '';
  let otherLast = null;
  function otherChatLast(on) {
    if (otherLast === on) return;
    otherLast = on;
    Promise.resolve(vscode.commands.executeCommand('setContext', CONTEXT_OTHER_CHAT, on)).catch(() => { otherLast = null; });
  }
  /* A Claude Code panel's tab coming to the front, or its group taking the focus with that tab in front. */
  const otherTabAhead = () => {
    const t = activeTab();
    if (t && t.input instanceof vscode.TabInputWebview && OTHER_CHAT.test(String(t.input.viewType || ''))) otherChatLast(true);
  };
  subs.push(vscode.window.tabGroups.onDidChangeTabs(otherTabAhead));
  if (typeof vscode.window.tabGroups.onDidChangeTabGroups === 'function') subs.push(vscode.window.tabGroups.onDidChangeTabGroups(otherTabAhead));
  /* Which of the extension's pages has the keyboard (src/host/page-keys.js). */
  const pageKeys = createPageKeys();
  const frontChat = () => {
    const list = [...chats];
    return list.find((c) => c.conversation && c.conversation.id === frontId) || list[list.length - 1] || null;
  };
  /* The chat page that Open (the editor title bar's button) and the commands that add a file or a reference to a
     conversation go to: frontChat(). With no chat tab open, the page the empty Agent Tower Chat view holds for a new
     conversation does not count, so that they start a conversation in a tab, of the agent the New bar shows; that page
     is in front whenever the view is on the screen. */
  const usedChat = () => {
    const c = frontChat();
    if (!c || !c.conversation || !sidebar.isSidebar(c.panel)) return c;
    let standby = '';
    try { standby = sidebar.standbyOne(); } catch (_) { standby = ''; }
    if (!standby || c.conversation.id !== standby) return c;
    return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((t) => ap.isChatTab(t)) ? c : null;
  };
  let addsToCodex = null;
  function noteAddTarget() {
    const c = usedChat();
    const on = !!(c && c.conversation && c.conversation.engine === 'codex');
    if (on === addsToCodex) return;
    addsToCodex = on;
    Promise.resolve(vscode.commands.executeCommand('setContext', CONTEXT_CODEX_ADDS, on)).catch(() => { addsToCodex = null; });
  }
  /* The chat page a key or the Command Palette means: the chat sidebar's when the key was pressed there (`where`
     'sidebar'), else the active chat tab's, else the chat tab used last. */
  const pageMeant = (arg) => {
    const list = [...chats];
    const side = list.find((c) => sidebar.isSidebar(c.panel)) || null;
    if (arg && arg.where === 'sidebar' && side) return side;
    const tab = activeTab();
    const id = ap.isChatTab(tab) ? ap.sessionOfUri(tab.input.uri) : '';
    return (id && list.find((c) => c.conversation && c.conversation.id === id && c !== side)) || frontChat();
  };
  /* Where Open shows the chat (agentTower.chat.preferredLocation, src/host/preferred-location.js). */
  const preferredLocation = createPreferredLocation(vscode, brand.prefix, { log });
  /* At the right of the status bar, where the Claude Code panel has its ✻ Claude Code: how the chat pages draw a reply
     still being written (agentTower.chat.replyStreaming), which a click changes for all of them
     (src/host/reply-streaming-item.js). */
  const replyStreamingItem = createReplyStreamingItem(vscode, brand.prefix, { name: brand.displayName, log });
  subs.push(replyStreamingItem, vscode.commands.registerCommand(`${brand.prefix}.chooseReplyStreaming`, () => replyStreamingItem.choose()));
  /* Runs `fn` on the chat page `pick` gives, usedChat by default, after bringing it forward and focusing it, or on a new
     conversation's tab when it gives none. */
  async function toFrontChat(fn, pick = usedChat) {
    let chat = pick();
    if (!chat) {
      const id = await newConversationId({ waits: true });
      if (!id) return false;
      for (let i = 0; i < 150 && !chat; i++) {
        chat = [...chats].find((c) => c.conversation && c.conversation.id === id) || null;
        if (!chat) await new Promise((r) => setTimeout(r, 100));
      }
      if (!chat) return false;
    }
    chat.panel.reveal(chat.panel.viewColumn, false);
    fn(chat);
    return true;
  }
  const folderPaths = () => (vscode.workspace.workspaceFolders || []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath);
  const selectedIn = (file, editor) => (editor && editor.document && editor.document.uri.fsPath === file && editor.selection && !editor.selection.isEmpty ? mentions.linesOf(editor.selection) : {});
  /* The @ reference for a file, with the lines selected in `editor` when it shows that file. */
  const refOf = (file, editor) => mentions.refFor(file, { folders: folderPaths(), ...selectedIn(file, editor) });

  const drafts = new Map();
  /* The text of each Pasted text card in a restored tab's draft, kept for the page of the tab that replaces it
     (carryRestored), which shows them as cards again. */
  const restoredPastes = new Map();
  /* The drafts of this window's pages, which outlive the extension host (src/host/kept-drafts.js). */
  const draftRecord = createDraftRecord({ memo: context.globalState });

  /*
   * Agent Tower's prefill: brings conversation `id` to the front in this window, opening its tab as openSession() does.
   */
  async function prefill(id, text, deadline) {
    const chatOf = () => [...chats].find((c) => c.conversation && c.conversation.id === id) || null;
    let chat = chatOf();
    if (!chat) {
      const opened = await openSession(id).catch(() => false);
      if (!opened) return { outcome: 'notReceived', reason: 'the conversation could not be opened in this window' };
      while (!(chat = chatOf()) && Date.now() < deadline - 200) await new Promise((r) => setTimeout(r, 100));
      if (!chat) return { outcome: 'notReceived', reason: 'the tab opened, but its chat page was not ready in time' };
    }
    chat.panel.reveal(chat.panel.viewColumn, false);
    const ok = await chat.prefill(text, Math.max(0, deadline - Date.now()));
    if (ok === true) return { outcome: 'drafted' };
    if (ok === 'noBox') return { outcome: 'notReceived', reason: 'its chat page shows no message box for it' };
    if (ok === false) return { outcome: 'notReceived', reason: 'the chat page did not take the text' };
    return { outcome: 'uncertain', reason: 'the chat page did not answer within the deadline' };
  }

  /*
   * Puts the user's own answer from the Answer view in the message box of `id`'s chat tab here, without sending it or
   * taking the focus, while the page waits for the user to trust the conversation's folder. A box that already holds
   * text is left alone.
   */
  async function draftMessage(id, text, deadline) {
    const chat = [...chats].find((c) => !c.disposed && c.conversation && c.conversation.id === id) || null;
    if (!chat) return { outcome: 'notReceived', reason: 'the conversation has no chat tab in this window' };
    const r = await chat.draftMessage(text, Math.max(0, deadline - Date.now()));
    if (r === 'drafted') return { outcome: 'drafted' };
    if (r === 'busy') return { outcome: 'notReceived', reason: 'its message box already has text in it' };
    if (r === null) return { outcome: 'uncertain', reason: 'the chat page did not answer within the deadline' };
    return { outcome: 'notReceived', reason: 'the chat page did not take the text' };
  }

  /*
   * Whether this window's conversations run tools without asking. They ask first only under this extension's rules
   * (agentTower.chat.opencode.askPermissions, src/opencode/server.js asksFirst); Edit automatically still counts as
   * asking, since it allows only edits in the project folder and asks before commands. OpenCode's own policy is not
   * read here, and its built-in build agent runs tools unasked.
   */
  const runsUnasked = () => {
    const o = settings.options();
    return !require('./src/opencode/server').asksFirst({ permissions: o.permissions !== false, env: o.env });
  };

  /* Fork from here: the conversation's engine copies the history before the user message `target` into a new
     conversation, which opens in a tab of its own with that message in its box; from a reply's Fork from here
     (`target.branch`) the box stays empty, as the copy is meant to go on from that reply. Fork session and rewind
     code (`target.code`) also puts the files back as they were before the message, once the user has confirmed the
     files that a staging of mode 'code' lists (src/host/rewind.js codeConfirmation); the engine's line on files it
     left alone (the copy's `codeRewind`) is then shown as a warning, as Claude Code's panel shows it. */
  async function forkFromMessage(id, target, chat = null) {
    const mid = rewinding.messageOf(target, target.messageId ? [] : await backend.userMessages(id));
    if (!mid) throw new Error(`Cannot fork here: ${engineLabel(id)}'s copy of the conversation does not have this message.`);
    if (target.code === true) {
      const staged = await checkingCode(backend.rewindStage(id, mid, { mode: 'code' }));
      await backend.rewindClear(id).catch((e) => log(`clearing the staged rewind of ${id}: ${(e && e.message) || e}`));
      const ask = rewinding.codeConfirmation(staged, { fork: true, cwd: cwdOfConversation(id), subject: (target && target.text) || '' });
      if ((await askCode(chat, target, staged, ask, true, cwdOfConversation(id))) !== ask.button || !ask.button) return null;
    }
    const f = await backend.forkBefore(id, mid, target.code === true ? { code: true } : undefined);
    copyMade(id, f);
    if (f.cwd) folders.set(f.id, f.cwd);
    if (target.text && target.branch !== true) drafts.set(f.id, target.text);
    log(`forked ${id} before ${mid} as ${f.id}${target.code === true ? ', its files put back' : ''}`);
    await nameFork(id, f.id, mid, target);
    const opened = await openSession(f.id);
    const skipped = target.code === true && f.codeRewind && typeof f.codeRewind === 'object' ? f.codeRewind : null;
    if (skipped && Number(skipped.skippedLinks) > 0 && typeof skipped.text === 'string' && skipped.text) warn(skipped.text);
    return opened;
  }

  /* A Claude Code copy `copyId` of conversation `id` from before its message `mid` is named as the Claude Code panel
     names a fork, the conversation's title and " (fork)". From the first message the panel starts a new conversation
     instead, untitled ("Claude Code" on its tab), so that one is left unnamed. */
  async function nameFork(id, copyId, mid, target) {
    const from = backend.engineOf(id) === 'claude' && !(await firstMessage(id, mid, target)) ? plainTitle(titleOf(id)) : '';
    if (from) await renameConversation(copyId, / \(fork\)$/.test(from) ? from : `${from} (fork)`).catch((e) => log(`naming the fork ${copyId}: ${(e && e.message) || e}`));
  }

  /* What a copy `f` of conversation `from` brings along, as Claude Code's panel finishes a fork, before the copy opens:
     the bookmarks of the original's pages here go to the copy's page, named by the records the copy says it made of
     the original's (`copiedFrom`, src/ui/fork-marks.js), and its word on what it could not copy (`copyNotice`, as a
     plan) is shown as a warning. */
  function copyMade(from, f) {
    if (!f || typeof f !== 'object') return;
    const records = f.copiedFrom && typeof f.copiedFrom === 'object' ? f.copiedFrom.records : null;
    if (records && typeof records === 'object' && typeof f.id === 'string') {
      const marks = require('./src/ui/fork-marks');
      const named = pagesOf(from).flatMap((c) => (typeof c.marksByMessage === 'function' ? c.marksByMessage() : []));
      marks.hold(f.id, marks.copied(named, records));
    }
    if (typeof f.copyNotice === 'string' && f.copyNotice) warn(f.copyNotice);
  }
  /* The chat pages here that show conversation `id`. */
  const pagesOf = (id) => [...chats].filter((c) => !c.disposed && c.conversation && c.conversation.id === id);
  /* A page of conversation `id` once it has said it is ready: one there now, or the first made within `ms`; null when
     none is. For a word to the page of a conversation just started (codex-cmds.js tellPage). */
  const pageWaiters = new Set();
  function readyPageOf(id, ms) {
    const ready = (c) => c.whenReady(ms).then((ok) => (ok && !c.disposed ? c : null));
    const now = pagesOf(id)[0];
    if (now) return ready(now);
    return new Promise((resolve) => {
      const done = (c) => { clearTimeout(timer); pageWaiters.delete(wake); resolve(c); };
      const wake = (c) => { if (c && !c.disposed && c.conversation && c.conversation.id === id) ready(c).then(done); };
      const timer = setTimeout(() => done(null), ms);
      pageWaiters.add(wake);
    });
  }
  /* The chat page a command of the page's right-click menu acts on. `ctx` is the page's data-vscode-context (chat.js
     menuContext), which names the conversation, with `webview`, the view type VS Code adds of the webview the menu was
     opened in: of the pages here that show the conversation, a tab's or the sidebar's as that names, and then the one
     in front. */
  const menuPage = (ctx) => {
    const id = ctx && typeof ctx.agentTowerChatSession === 'string' ? ctx.agentTowerChatSession : '';
    const pages = id ? pagesOf(id) : [];
    const tab = ctx && typeof ctx.webview === 'string' && ctx.webview ? ctx.webview === ap.VIEW_TYPE : null;
    const rank = (c) => (tab !== null && (c.panel && c.panel.inSidebar === true) !== tab ? 2 : 0) + (c.panel && c.panel.active === true ? 1 : 0);
    return pages.reduce((best, c) => (!best || rank(c) > rank(best) ? c : best), null);
  };

  async function branchThrough(id, conv, turnId) {
    const f = await conv.forkThrough(turnId);
    if (!f || !f.id) throw new Error('Codex did not return the new conversation.');
    titleRecords.noteCreated(f.id);
    if (f.cwd) folders.set(f.id, f.cwd);
    log(`branched ${id} through turn ${turnId} as ${f.id}`);
    return openSession(f.id);
  }

  /* What a Codex page's safer suggestions go on with in a new chat (src/host/codex-timeline.js recourseFollow): a copy
     of conversation `id` from before a turn, opened in a tab of its own, sent a message once it is open. */
  function recourseFrom(id) {
    return {
      fork: (turnId) => backend.forkBefore(id, turnId),
      made: (f) => { titleRecords.noteCreated(f.id); if (f.cwd) folders.set(f.id, f.cwd); log(`forked ${id} from before a refused turn as ${f.id}`); },
      open: (copyId) => openSession(copyId),
      ready: (copyId) => manager.has(copyId),
      onChange: (fn) => manager.onDidChange(fn),
      send: (copyId, text, extra) => deliverHere(copyId, text, extra),
    };
  }

  /* The folder of conversation `id` as this window knows it, for the paths a confirmation lists. */
  const cwdOfConversation = (id) => {
    const e = manager.get(id);
    return String((e && e.conversation && e.conversation.cwd) || (manager.snapshot(id) || {}).cwd || '');
  };
  /* `staging`, a staging of the code, with Claude Code's panel's Checking code changes… shown while it takes longer
     than a moment (an engine may have to start the conversation's program first). Resolves or rejects as it does. */
  const CHECKING_AFTER_MS = 300;
  const checkingCode = (staging) => {
    let settled = false;
    const quiet = staging.then(() => { settled = true; }, () => { settled = true; });
    if (typeof vscode.window.withProgress === 'function' && vscode.ProgressLocation) {
      setTimeout(() => {
        if (settled) return;
        told.push(rewinding.CHECKING);
        Promise.resolve(vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: rewinding.CHECKING }, () => quiet)).catch(() => {});
      }, CHECKING_AFTER_MS);
    }
    return staging;
  };
  /* A modal message of `kind` ('warning' or 'info'); resolves with the button picked, or undefined. */
  const showModal = (kind, message, detail, ...buttons) => {
    told.push(String(message));
    if (told.length > 50) told.shift();
    /* A rewind's files and the program's words can be long: the dialog keeps what fits on the screen (src/long-dialog.js). */
    return Promise.resolve(longDialog.ask(vscode, { kind: kind === 'info' ? 'info' : 'warning', message, detail, buttons })).catch(() => undefined);
  };
  /* The question of Rewind code to here or Fork session and rewind code (`fork`): on the page (rewind.js codePage),
     where a staging that cannot put the files back shows the program's words and a greyed Rewind; in a modal of the
     window otherwise (`ask`, codeConfirmation), one that cannot only saying why. Resolves with the button picked. */
  const askCode = async (chat, target, staged, ask, fork, cwd) => {
    const page = rewinding.codePage(staged, { fork, cwd });
    const asked = chat && typeof chat.ask === 'function' ? await chat.ask({ ...page, quote: (target && target.text) || '' }) : null;
    if (asked !== null) { told.push(String(ask.message)); if (told.length > 50) told.shift(); return asked; }
    return ask.button ? showModal('warning', ask.message, ask.detail, ask.button) : showModal(fork ? 'warning' : 'info', ask.message, ask.detail);
  };
  /* A rewind's question, asked as the Claude Code panel's new look asks it: in a box at the top of `chat`'s page that
     quotes the message (ChatPanel ask), `buttons` being labels or { label, description }; in a modal of the window
     where the page cannot ask. Resolves with the label picked, or undefined. */
  const askRewind = async (chat, target, message, detail, buttons) => {
    const asked = chat && typeof chat.ask === 'function' ? await chat.ask({ title: message, quote: (target && target.text) || '', detail, buttons }) : null;
    if (asked === null) return showModal('warning', message, detail, ...buttons.map((b) => (typeof b === 'string' ? b : b.label)));
    told.push(String(message));
    if (told.length > 50) told.shift();
    return asked;
  };

  /*
   * Rewinds conversation `id` to before the user message `target` points to (src/host/rewind.js), taking back what
   * its engine's rewindModes() offer (src/engines/contract.js). One mode: the engine stages it, the user confirms, and
   * the page is redrawn from the history the engine then returns; a staging that has put the files back already (an
   * OpenCode's of a host of an earlier build) Cancel undoes. More than one (Claude Code's, OpenCode's): the user picks
   * Code and conversation, Conversation only or Code only, of those offered, as in Claude Code's panel. `how.mode`
   * 'code' is Rewind code to here, which leaves the conversation as it is, and 'conversation' Rewind session to here,
   * which asks nothing. Resolves whether something was rewound.
   */
  const rewindsRunning = new Set();
  async function rewindTo(id, chat, target, how = {}) {
    const e = manager.get(id);
    if (!e || rewindsRunning.has(id)) return false;
    rewindsRunning.add(id);
    try {
      const mid = rewinding.messageOf(target, target.messageId ? [] : await backend.userMessages(id));
      if (!mid) throw new Error(`${engineLabel(id)}'s copy of the conversation does not have this message, so nothing was rewound.`);
      if (how && how.mode === 'code') return await rewindCode(id, e, chat, target, mid);
      /* Rewind session to here: the conversation goes back to before the message with nothing to confirm, as in Claude
         Code's panel; the files stay. A conversation that holds work by then goes on in a fork beside it. */
      if (how && how.mode === 'conversation') return await rewound(id, e, chat, target, mid, 'conversation', await backend.rewindStage(id, mid, { mode: 'conversation' }), false, holdsWork(chat));
      const modes = await backend.rewindModes(id);
      if (modes.length > 1) return await rewindChoosing(id, e, chat, target, mid, modes);
      const mode = modes[0] || 'conversation';
      const staged = await backend.rewindStage(id, mid, mode === 'conversation' ? undefined : { mode });
      log(`rewind of ${id} to before ${mid} (${mode}) staged: ${staged.files.length} files, tracked ${staged.tracked}`);
      /* A staging that has not put its files back yet is confirmed as Claude Code's panel confirms it. */
      if (mode === 'both' && staged.restored !== true && staged.tracked !== false) return await rewindChoosing(id, e, chat, target, mid, modes, staged);
      const ask = rewinding.confirmation(mode === 'conversation' ? { ...staged, conversationOnly: true } : staged);
      if ((await askRewind(chat, target, ask.message, ask.detail, [REWIND])) !== REWIND) {
        await backend.rewindClear(id);
        log(`rewind of ${id} cancelled; files restored`);
        return false;
      }
      return await rewound(id, e, chat, target, mid, mode, staged);
    } finally {
      rewindsRunning.delete(id);
    }
  }

  /* The choice of what goes back, from a staging of the first mode that puts files back (`staged` when made already):
     the files it lists, and the choices it says commit can take (src/host/rewind.js choiceConfirmation); a staging
     that fails leaves the conversation alone to choose, with the engine's words. Picking another mode than the one
     staged commits that one when the staging offers it, as Claude Code's engine takes it, and stages it first
     otherwise. */
  async function rewindChoosing(id, e, chat, target, mid, modes, staged = null) {
    const codeMode = modes.find(rewinding.touchesCode) || '';
    let error = '';
    if (codeMode && !staged) {
      try { staged = await checkingCode(backend.rewindStage(id, mid, { mode: codeMode })); } catch (err) { error = String((err && err.message) || err); }
    }
    const first = await firstMessage(id, mid, target);
    /* A conversation that holds work goes on in a fork of itself, as the Claude Code panel's new look says. */
    const held = !first && holdsWork(chat);
    const cwd = cwdOfConversation(id);
    const ask = rewinding.choiceConfirmation({ modes, staged, error, cwd, subject: (target && target.text) || '', first, held });
    const clear = () => (staged ? backend.rewindClear(id).catch((err) => log(`clearing the staged rewind of ${id}: ${(err && err.message) || err}`)) : Promise.resolve());
    if (!ask.buttons.length) { await clear(); throw new Error(error || 'Nothing in this conversation can be rewound to here.'); }
    const one = ask.buttons.length === 1;
    /* On the page, as the Claude Code panel's new look asks: the choices a list to pick from, then Rewind (choicePage);
       in a modal of the window where the page cannot ask. */
    const page = rewinding.choicePage({ modes, staged, error, cwd, first, held });
    const onPage = chat && typeof chat.ask === 'function' ? await chat.ask({ ...page, quote: (target && target.text) || '' }) : null;
    if (onPage !== null) told.push(String(ask.message));
    const pick = onPage !== null ? onPage : await showModal('warning', ask.message, ask.detail, ...(one ? [REWIND] : ask.buttons.map((b) => b.label)));
    const chosen = one ? (pick === REWIND || (pick && pick === ask.buttons[0].label) ? ask.buttons[0] : null) : ask.buttons.find((b) => b.label === pick) || null;
    if (!chosen) { await clear(); log(`rewind of ${id} cancelled`); return false; }
    if (staged && chosen.mode !== codeMode && Array.isArray(staged.modes) && staged.modes.includes(chosen.mode)) return rewound(id, e, chat, target, mid, chosen.mode, staged, true, first || held);
    if (!staged || chosen.mode !== codeMode) {
      await clear();
      staged = await backend.rewindStage(id, mid, { mode: chosen.mode });
    }
    return rewound(id, e, chat, target, mid, chosen.mode, staged, false, first || held);
  }
  /* Whether the conversation of `chat` holds work (ChatPanel holdsWork): a turn, or what its background pill counts. */
  function holdsWork(chat) {
    try { return !!chat && typeof chat.holdsWork === 'function' && chat.holdsWork() === true; } catch (_) { return false; }
  }
  /* Whether `mid` is the first of the user's messages in conversation `id`: by the engine's list (OpenCode's rows carry
     `id`, Claude Code's `messageId`), else by the place the page gave (`target.ordinal`). */
  async function firstMessage(id, mid, target) {
    try {
      const users = await backend.userMessages(id);
      if (Array.isArray(users) && users.length && users[0]) return (users[0].id || users[0].messageId) === mid;
    } catch (_) { /* the page's place below */ }
    return !!target && Number(target.ordinal) === 0;
  }

  /* Rewind code to here: the files go back as they were before the message, once the user has seen which; the
     conversation stays. */
  async function rewindCode(id, e, chat, target, mid) {
    const staged = await checkingCode(backend.rewindStage(id, mid, { mode: 'code' }));
    const ask = rewinding.codeConfirmation(staged, { cwd: cwdOfConversation(id), subject: (target && target.text) || '' });
    const pick = await askCode(chat, target, staged, ask, false, cwdOfConversation(id));
    if (!ask.button || pick !== ask.button) {
      await backend.rewindClear(id).catch((err) => log(`clearing the staged rewind of ${id}: ${(err && err.message) || err}`));
      return false;
    }
    return rewound(id, e, chat, target, mid, 'code', staged);
  }

  /* Carries out the staged rewind and shows what is left: the conversation redrawn with the message back in the box,
     or for 'code' the conversation as it was, which the engine gives Claude Code's line that the code went back. An
     engine that goes on in a new conversation (commit gives its id) has that one open in place of this one, its
     message in the box, and its word on files it left alone (`warning`) shown as a warning, as Claude Code's panel
     shows it; the conversation it went on from, which keeps the later messages, is archived, as the choice's words
     say (src/host/rewind.js). `named` commits in `mode` rather than the mode staged. */
  async function rewound(id, e, chat, target, mid, mode, staged, named = false, beside = false) {
    const r = await (named ? backend.rewindCommit(id, { mode }) : backend.rewindCommit(id));
    if (r && typeof r === 'object' && typeof r.id === 'string' && r.id && r.id !== id) {
      if (r.cwd) folders.set(r.id, r.cwd);
      if (mode !== 'code' && target.text) drafts.set(r.id, target.text);
      copyMade(id, r);
      log(`rewound ${id} to before ${mid} (${mode}); it goes on as ${r.id}${beside ? ', beside it' : ''}`);
      /* From the conversation's first message, or while it holds work (`beside`), the Claude Code panel opens the new
         conversation in a tab of its own and leaves this one as it is, in its tab and in the list; the one beside it is
         a fork of it, and named so. */
      if (beside) {
        await nameFork(id, r.id, mid, target);
        await openSession(r.id, 'tab');
        if (typeof r.warning === 'string' && r.warning) warn(r.warning);
        return true;
      }
      const inSidebar = sidebar.current() === id;
      if ((await openSession(r.id, inSidebar ? 'sidebar' : 'tab')) && !inSidebar) await closeShown(id);
      if (typeof r.warning === 'string' && r.warning) warn(r.warning);
      const agent = engineAgents.AGENTS.find((a) => a.engine === backend.engineOf(id));
      /* The copy takes the place of the original in the session list as well, as in Claude Code's panel: its group,
         and its pin and title colour (src/host.js takePlace), before the original is archived. */
      if (core && typeof core.takePlace === 'function') {
        try { await core.takePlace({ sourceId: agent ? agent.id : ap.ID, fromId: id, toId: r.id }); } catch (_) { /* the copy keeps its own place */ }
      }
      const kept = await archiving.archiveHere(core, agent ? agent.id : ap.ID, id);
      log(`the conversation ${id} the rewind went on from: ${kept.outcome}${kept.reason ? ` (${kept.reason})` : ''}`);
      return true;
    }
    if (mode === 'code') {
      log(`rewound the code of ${id} to before ${mid}`);
      return true;
    }
    const events = await e.conversation.reload();
    chat.rewindView(target.itemId, historyFor(events).events, target.text);
    log(`rewound ${id} to before ${mid} (${mode})`);
    return true;
  }

  /* A copy of the whole conversation `id`, opened in a tab of its own, or in the sidebar with `where` 'sidebar', its
     message box holding `draft`: { id, opened }, or null when its engine cannot make one or making it failed, which the
     user is told. */
  async function forkWhole(id, where = 'tab', draft = '') {
    if (!backend.canFork(id)) { tell(`${engineLabel(id)} cannot fork this conversation from here.`); return null; }
    /* As Claude Code's panel's /fork, a conversation with nothing in it yet, and one whose engine says a turn of it is
       still running (code 'busy'), are told so by a line in the conversation; other failures are errors. */
    if (nothingToFork(id)) { lineIn(id, NOTHING_TO_FORK); return null; }
    /* Codex's panel says Branching chat… while the copy is made, and Failed to branch chat when that fails. */
    const words = require('./src/host/fork-words').forkWords(backend.engineOf(id));
    let f;
    try {
      const making = backend.forkSession(id);
      if (words.during && typeof vscode.window.withProgress === 'function' && vscode.ProgressLocation) {
        const quiet = Promise.resolve(making).catch(() => {});
        Promise.resolve(vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: words.during }, () => quiet)).catch(() => {});
      }
      f = await making;
    } catch (e) {
      if (e && e.code === 'busy') { lineIn(id, String(e.message || STILL_WORKING)); return null; }
      fail(words.failed, e);
      return null;
    }
    copyMade(id, f);
    titleRecords.noteCreated(f.id);
    folders.set(f.id, f.cwd);
    log(`forked ${id} as ${f.id}`);
    if (draft) drafts.set(f.id, draft);
    return { id: f.id, opened: (await openSession(f.id, where)) === true };
  }
  const NOTHING_TO_FORK = 'There is nothing to fork yet.';
  const STILL_WORKING = 'Claude is still working. Fork the session once it has finished.';
  /* Whether the pages here that show conversation `id` have nothing of it to copy: no message and no reply, and no
     earlier turns to load, while the conversation has had no message or reply. The /clear a new session shows after
     one (`cleared`) went to no program, so it does not count as a message. false when no page here shows it. */
  const nothingToFork = (id) => {
    const pages = pagesOf(id);
    const s = manager.snapshot(id);
    return pages.length > 0 && !(s && (s.lastUserAt > 0 || s.lastReplyAt > 0))
      && pages.every((c) => !c.state.earlier && !c.state.items.some((it) => (it.kind === 'user' && it.cleared !== true) || it.kind === 'text'));
  };
  /* `text` as a grey line in conversation `id`, on each page here that shows it; told as a notice when none does. */
  const lineIn = (id, text) => {
    const pages = pagesOf(id);
    if (!pages.length) { tell(text); return; }
    for (const c of pages) c.noteLine(text);
  };
  /* /fork [prompt]: the copy opens with the words typed after the command in its message box, not sent, as Claude
     Code's panel puts them in the copy's box. */
  async function forkWithWords(id, words, where = 'tab') {
    const f = await forkWhole(id, where, String(words || '').trim());
    return !!f && f.opened;
  }
  /* Clear session on a Claude Code page: a new conversation in its place (src/host/claude-clear.js). */
  const { createClaudeClear, repliedOn } = require('./src/host/claude-clear');
  const claudeClear = createClaudeClear({ vscode, snapshot: (id) => manager.snapshot(id), asking: (st) => asking(st),
    goesOn: () => backend.usesHost, create: (o) => newConversationId(o), log, rename: (id, t) => renameConversation(id, t),
    /* Shows the /clear and its line on the new conversation's page once that page is open (at most CLEAR_NOTE_MS
       later). */
    noteOn: async (id, text, words) => {
      const chat = await clearedPage(id);
      if (chat) chat.clearedLines(words, text);
    },
    /* Whether the conversation has had a reply, as its pages here show it (repliedOn). */
    replied: (id) => repliedOn(pagesOf(id).map((c) => c.state)),
    /* The new conversation's page in front, its message box focused, as the Claude Code panel's after /clear. */
    focus: async (id) => {
      const chat = await clearedPage(id);
      if (!chat) return false;
      chat.panel.reveal(chat.panel.viewColumn, false);
      chat.focusInput();
      return true;
    } });
  const CLEAR_NOTE_MS = 15000;
  /* The page of conversation `id` once it is open, at most CLEAR_NOTE_MS from now; null if it does not open by then. */
  async function clearedPage(id) {
    const chatOf = () => [...chats].find((c) => !c.disposed && c.conversation && c.conversation.id === id) || null;
    const until = Date.now() + CLEAR_NOTE_MS;
    let chat = chatOf();
    while (!chat && Date.now() < until) { await new Promise((r) => setTimeout(r, 100)); chat = chatOf(); }
    return chat;
  }

  /* The name of a conversation's agent, for the words the page and the commands show; 'This agent' for one whose
     engine the router does not know (src/host/agent-words.js). */
  function engineLabel(id) {
    return agentWords.agentOrThis(backend.engineOf(id));
  }

  /* The information box's rows (src/host/info-rows.js): its five, and for OpenCode the version running. */
  async function infoRows(id) {
    const e = manager.get(id);
    const engine = backend.engineOf(id);
    const cwd = e ? e.cwd : '';
    if (engine !== 'opencode') {
      /* What the engine knows of the program running it (its process, where it keeps the conversation), when it says. */
      let own = [];
      try { const c = e && e.conversation; own = c && typeof c.info === 'function' ? await c.info() : []; } catch (err) { own = [{ label: 'Details', value: `unknown: ${(err && err.message) || err}` }]; }
      return infoBoxRows.engineRows({ id, cwd, own });
    }
    const info = backend.info();
    let db = '';
    try { db = (await backend.dataPaths()).db || 'not named by OpenCode'; } catch (err) { db = `unknown: ${(err && err.message) || err}`; }
    const version = info && info.version ? info.version.text || `${info.version.major}.${info.version.minor}.${info.version.patch}` : '';
    return infoBoxRows.openCodeRows({ id, cwd, pid: info ? info.pid : 0, version, db });
  }

  /* Connect a Model Provider. OpenCode is restarted only when no turn of an OpenCode conversation in this window is
     running, since a restart would end the turn; Claude Code's and Codex's run in programs of their own. The models it
     counts are OpenCode's, listed without waiting for the other engines. */
  /* Restarting OpenCode stops the background commands and subagents that run in it, but not a detached command. */
  /* A message held in the page's box is not in OpenCode, so a restart does not wait for it. */
  /* Nor does the wait for the answer to a question a reply left: no turn runs for it (afterTurn). */
  const asking = (s) => s.activity === 'waiting' && !(s.waitingFor && (s.waitingFor.kind === 'heldMessage' || s.waitingFor.afterTurn === true));
  const ofOpenCode = (s) => { const e = manager.get(s.sessionId); const en = e && e.conversation ? e.conversation.engine : ''; return !en || en === 'opencode'; };
  const idleHere = () => manager.list().filter(ofOpenCode).every((s) => s.activity !== 'working' && !asking(s) && !(s.background && s.background.length));
  const whenIdle = () => new Promise((resolve) => {
    if (idleHere()) { resolve(); return; }
    const d = manager.onDidChange(() => { if (idleHere()) { d.dispose(); resolve(); } });
  });
  let loginProgram = '';
  const logins = { opened: 0, refreshed: 0 };
  const login = createProviderLogin({
    vscode,
    launch: async () => {
      const found = await backend.detect();
      const info = backend.info();
      return loginLaunch({ found: loginProgram ? { ...found, path: loginProgram } : found, env: plan.launch(settings.options()).env, authMethods: info && info.authMethods });
    },
    done: async () => {
      const before = await backend.listModels('opencode').catch(() => []);
      const credsBefore = await (credsAtStart || Promise.resolve(null));
      credsAtStart = null;
      if (!idleHere()) {
        tell('OpenCode will restart for the new provider when the OpenCode turns running in this window have ended.');
        await whenIdle();
      }
      await backend.restart(plan.launch(settings.options()));
      let list = [];
      try { list = await backend.refreshModels('opencode'); } catch (e) { log(`listing the models after the sign-in failed: ${(e && e.message) || e}`); }
      const said = loginOutcome({ before: credsBefore, after: await backend.credentials(), had: before, now: list });
      tell(manager.ids().length ? said : `${said} Open a conversation to see the updated model list.`);
      await models.list().catch(() => null);
      for (const c of chats) c.reloadModels();
      logins.refreshed++;
    },
    fail,
    log,
  });
  subs.push(login);
  /* OpenCode's credentials as the terminal opens, to tell afterwards what the sign-in saved. The listing takes about a
     second, much less than signing in, so it is read while the terminal starts. */
  let credsAtStart = null;
  /* Sign In to an Agent, optionally for the engine and channel a link names (src/host/sign-in.js). */
  /* Claude Code's account read again after it signed in or out: the engine's (src/engines/claude/index.js
     accountChanged), which the conversation host passes on, then Account & usage's parts. */
  const claudeAccountChanged = () => {
    let e = null;
    try { e = backend.engine('claude'); } catch (_) { e = null; }
    if (e && typeof e.accountChanged === 'function') Promise.resolve().then(() => e.accountChanged()).catch((err) => log(`Claude Code's account could not be read again: ${(err && err.message) || err}`));
    if (engineSources && typeof engineSources.accountChanged === 'function') engineSources.accountChanged();
  };
  /* Codex's account read again after its sign-in in a terminal, which Codex's app-server takes in without saying so
     (src/engines/codex/account.js accountChanged); its pages and Account & usage hear the change from the engine. */
  const codexAccountChanged = () => {
    let e = null;
    try { e = backend.engine('codex'); } catch (_) { e = null; }
    if (e && typeof e.accountChanged === 'function') Promise.resolve().then(() => e.accountChanged()).catch((err) => log(`Codex's account could not be read again: ${(err && err.message) || err}`));
  };
  /* agy started before a sign-in is started again, once no turn runs, so that the next request runs signed in; its
     models are listed anew then, as agy offers them for the account. */
  const antigravitySignedIn = () => {
    let e = null;
    try { e = backend.engine('antigravity'); } catch (_) { e = null; }
    if (!e || typeof e.restart !== 'function') return;
    Promise.resolve().then(() => e.restart()).then(() => backend.refreshModels('antigravity'))
      .catch((err) => log(`Antigravity after its sign-in: ${(err && err.message) || err}`));
  };
  /* Those waiting for a sign-in's terminal to close, by engine id (signedIn). */
  const signInWaits = new Map();
  const signIn = createSignIn({ vscode, engines: () => backend.engines(), log, onClosed: (engineId) => {
    if (engineId === 'claude') claudeAccountChanged(); else if (engineId === 'codex') codexAccountChanged(); else if (engineId === 'antigravity') antigravitySignedIn();
    for (const done of signInWaits.get(engineId) || []) done();
    signInWaits.delete(engineId);
  } });
  /* Resolves once the terminal of a sign-in to `engineId` opened now has closed, or after SIGN_IN_WAIT_MS. */
  const SIGN_IN_WAIT_MS = 10 * 60 * 1000;
  const signedIn = (engineId) => new Promise((resolve) => {
    const timer = setTimeout(resolve, SIGN_IN_WAIT_MS);
    const list = signInWaits.get(engineId) || [];
    list.push(() => { clearTimeout(timer); resolve(); });
    signInWaits.set(engineId, list);
  });
  /* Open Claude Code in Terminal: a new claude in a terminal, as Claude Code's panel opens one (src/host/claude-terminal.js). */
  const claudeTerminal = createClaudeTerminal({ vscode, engine: () => (backend.engines() || []).find((x) => x && x.id === 'claude') || null,
    extensionPath: context.extensionPath, log });
  /* Open a New opencode Session in Terminal and Open a New Codex Session in Terminal: a new session of the agent's own
     program in a terminal, the program and environment its conversations run with (src/host/opencode-terminal.js,
     src/host/codex-terminal.js). */
  const openCodeTerminal = createOpenCodeTerminal({ vscode, found: () => Promise.resolve().then(() => backend.detect()).catch(() => null),
    env: () => settings.options().env, extensionPath: context.extensionPath, log });
  const codexTerminal = createCodexTerminal({ vscode, engine: () => (backend.engines() || []).find((x) => x && x.id === 'codex') || null,
    extensionPath: context.extensionPath, log });
  /* An OpenCode or Codex page's /terminal: its agent's program anew in a terminal, in the conversation's folder; for a
     Codex one on the channel it is on now and in the panel, as Claude Code's /terminal opens claude. An OpenCode one
     opens beside the editor, where OpenCode's extension opens opencode. */
  const terminalHere = (conv) => {
    const codex = conv.engine === 'codex';
    let channel = '';
    if (codex) {
      try {
        const o = (typeof conv.options === 'function' ? conv.options() || [] : []).find((x) => x && x.id === 'channel');
        channel = o ? String(o.value || '') : '';
      } catch (_) { channel = ''; }
    }
    return Promise.resolve(vscode.commands.executeCommand(codex ? CODEX_TERMINAL : OPENCODE_TERMINAL, { cwd: typeof conv.cwd === 'string' ? conv.cwd : '',
      ...(channel ? { channel } : {}), ...(codex ? { location: 'bottom' } : {}) }))
      .catch((e) => log(`opening ${codex ? 'Codex' : 'OpenCode'} in a terminal failed: ${(e && e.message) || e}`));
  };
  /* What a page or the Command Palette gives those commands: the folder, the channel and the place, when it names them. */
  const terminalArg = (arg) => (arg && typeof arg === 'object' && !Array.isArray(arg)
    ? { cwd: typeof arg.cwd === 'string' ? arg.cwd : '', channel: typeof arg.channel === 'string' ? arg.channel : '', location: arg.location === 'bottom' ? 'bottom' : '' } : {});
  /* The MCP servers dialog's Add server: `claude mcp add` (src/host/claude-mcp-add.js). */
  const claudeMcpAdd = require('./src/host/claude-mcp-add').createMcpAdd({ engines: () => backend.engines(), log });

  const connectProvider = () => {
    logins.opened++;
    if (!login.terminal) credsAtStart = backend.credentials();
    return login.run();
  };

  async function takeOver(id) {
    if (locks.ownWindow(id)) return takeBack(id);
    const choice = await ask(backend.usesHost ? BUSY_TEXT_HOST : BUSY_TEXT, TAKE_OVER);
    if (choice !== TAKE_OVER) return false;
    const r = await locks.requestTakeover(id);
    log(`taking over ${id}: ${r}`);
    if (r !== 'timeout') return true;
    const force = await Promise.resolve(vscode.window.showWarningMessage(FORCE_TEXT, { modal: true }, TAKE_ANYWAY)).catch(() => undefined);
    if (force !== TAKE_ANYWAY) return false;
    const lock = locks.acquire(id, { force: true });
    if (!lock.ok) fail('The conversation could not be taken over', lock.error || 'the lock kept changing');
    return lock.ok;
  }
  /*
   * The extension host this window had before a reload still holds it, as over Remote-SSH when the old connection was
   * not closed: taken back without asking, and by force when that host does not answer, since no other window has it.
   */
  async function takeBack(id) {
    const r = await locks.requestTakeover(id);
    log(`taking back ${id} from this window's earlier extension host: ${r}`);
    if (r !== 'timeout') return true;
    const lock = locks.acquire(id, { force: true });
    if (!lock.ok) fail('The conversation could not be taken back', lock.error || 'the lock kept changing');
    return lock.ok;
  }
  /* The holder's side: the conversation is let go here and its tabs go, also in a window whose client has gone. A turn
     still running is not stopped: the program finishes it with its input closed, and the window taking over goes on
     once it has (Claude Code's engine waits for such a process; another engine reports the conversation open
     elsewhere until then). */
  locks.onTakeover((id) => {
    const e = manager.get(id);
    const panels = e ? [...e.panels] : [];
    quietClose.add(id);
    setTimeout(() => quietClose.delete(id), 3000);
    /* The conversation's engine notes that its program ends because another window took it over, so that the window
       taking it over hears of the background work that ends with it (Claude Code's handOver()). */
    const conv = e && e.conversation;
    if (conv && typeof conv.handOver === 'function') { try { conv.handOver(); } catch (err) { log(`handing ${id} over: ${(err && err.message) || err}`); } }
    manager.close(id);
    for (const p of panels) { try { p.dispose(); } catch (_) { /* gone */ } }
    tell('This conversation was taken over by another VS Code window.');
  });

  /* Brings page `p` of a conversation forward. A chat tab's puts the sidebar behind it, which revealing a tab already in
     front does not tell by itself; the sidebar's page tells the sidebar (src/host/chat-sidebar.js viewPanel). */
  function bringForward(p) {
    if (!sidebar.isSidebar(p)) sidebar.tabInFront();
    p.reveal(p.viewColumn);
  }
  /* Brings the conversation's tab or the sidebar showing it in this window to the front, or opens it in a new tab or,
     with `where` 'sidebar', in the sidebar. A tab or sidebar there that shows only why the conversation did not open
     tries to open it again. Returns false when another window has it open and does not let go. A new tab goes where
     placeChat() puts it, `fromList` for a conversation picked in a list.
     `background`, a tab a supervisor opens (Agent Tower's openHere and session actions with `background`): it opens
     behind the tab in front of a group of chat tabs, or of the first group, nothing locked and the focus left where it
     is, and the conversation opens here with no page (openUnshown), so that it takes messages until the user clicks
     its tab. One shown already stays as it is. Not in the sidebar, which shows one conversation at a time.
     `unshown`, one a supervisor opens with no tab: the conversation opens here with no page and no tab, its agent going
     on in the conversation host or in this window until the user opens it. Neither asks to take over a conversation
     another window has: it does not open then. */
  async function openSession(id, where = 'tab', { fromList = false, viewColumn = 0, background = false, unshown = false } = {}) {
    const panel = manager.panelOf(id);
    if (panel && (background || unshown)) return true;
    if (panel) { bringForward(panel); return true; }
    if (unshown) return openNowhere(id);
    if (background && where !== 'sidebar' && where !== 'window') return openBehind(id);
    if (locks.holder(id) && !(await takeOver(id))) return false;
    if (where === 'sidebar') {
      const shown = await sidebar.open(id);
      editor.reopen(id);
      return shown;
    }
    /* A tab restored after a reload and not shown since has no page yet, and its resource may carry an older title:
       that tab is brought to the front rather than a second one opened beside it. */
    const tab = chatTabs(id)[0];
    const cfg = vscode.workspace.getConfiguration(brand.prefix);
    /* Open in Primary Editor (`primary`) puts the tab in a group of chat tabs or the active one, nothing locked; Open in
       New Window (`window`) moves it to a window of its own, as the Claude Code panel's do, its group locked there as
       agentTower.chat.lockEditorGroups says. */
    if (!tab && (where === 'primary' || where === 'window')) {
      await vscode.commands.executeCommand('vscode.openWith', ap.uriOf(id, titleOf(id)), ap.VIEW_TYPE,
        { preview: false, viewColumn: where === 'primary' ? primaryColumn(vscode, ap.isChatTab) : vscode.ViewColumn.Active });
      /* VS Code shows the tab once it has its opening block (chat-editor.js resolveShown), before its conversation has
         opened; this waits for the opening too. */
      await editor.settled(id);
      if (where === 'window') {
        await vscode.commands.executeCommand('workbench.action.moveEditorToNewWindow');
        if (cfg.get('lockEditorGroups', true) !== false) await lockChatGroup(id);
      }
      editor.reopen(id);
      return true;
    }
    /* A group named by the caller (src/host/official-tabs.js) takes the tab as it is, nothing locked. */
    const place = tab ? null : viewColumn ? { viewColumn, lock: false } : placeChat(vscode, ap.isChatTab, { lock: cfg.get('lockEditorGroups', true) !== false, fromList,
      inActiveGroup: cfg.get('openSessionsInActiveGroup', false) === true });
    await vscode.commands.executeCommand('vscode.openWith', tab ? tab.input.uri : ap.uriOf(id, titleOf(id)), ap.VIEW_TYPE,
      { preview: false, viewColumn: tab ? tab.group.viewColumn : place.viewColumn });
    await editor.settled(id);
    if (place && place.lock) await lockChatGroup(id);
    editor.reopen(id);
    return true;
  }
  /* What a source passes on of where a supervisor's conversation opens ({ background } or { unshown }, Agent Tower's). */
  const placeHow = (how) => (how && how.unshown === true ? { unshown: true } : how && how.background === true ? { background: true } : {});
  /* The folder a supervisor's new conversation works in when it is not the window's: the worktree Agent Tower made for
     it (src/supervisors/open-worktree.js). */
  const folderHow = (how) => (how && typeof how.folder === 'string' && path.isAbsolute(how.folder) ? { folder: how.folder } : {});
  /* The model and effort a supervisor's new conversation starts with, as the sources picked them (pickModel). */
  const chosenHow = (how) => Object.assign(how && typeof how.model === 'string' && how.model ? { model: how.model } : {},
    how && typeof how.effort === 'string' && how.effort ? { effort: how.effort } : {});
  /* The sources' check of a model and effort a supervisor named for a new conversation, against what the engine lists
     here (src/host/open-choice.js). */
  const pickModel = (engine, want) => backend.listModels().catch(() => [])
    .then((listed) => { const choice = require('./src/host/open-choice'); return choice.pick(choice.ofEngine(listed, engine), engine, want); });
  /* openSession()'s `background`: a chat tab of `id` behind the one in front of its group, and the conversation open
     with no page. A tab of it already there, as one VS Code restored, stays where it is. */
  async function openBehind(id) {
    if (!chatTabs(id).length) {
      const column = chatColumn(vscode, ap.isChatTab);
      const group = (vscode.window.tabGroups.all || []).find((g) => g.viewColumn === column) || vscode.window.tabGroups.activeTabGroup;
      await vscode.commands.executeCommand('_workbench.openWith', ap.uriOf(id, titleOf(id)), ap.VIEW_TYPE,
        [group && group.viewColumn > 0 ? group.viewColumn - 1 : -1, { inactive: true, preserveFocus: true, pinned: true, index: group ? (group.tabs || []).length : 0 }]);
    }
    return openNowhere(id);
  }
  /* openSession()'s `unshown`, and the conversation of openBehind(): open here with no page (openUnshown). */
  async function openNowhere(id) {
    if (manager.has(id)) return true;
    const r = await openUnshown(id);
    if (!r.ok) log(`${id} did not open with no page: ${r.error || 'another window has it'}`);
    return !!r.ok;
  }
  /* Conversation `to`, picked in the Recent sessions on `from`'s page in a tab. Where that page has nothing in it yet,
     `to` takes the tab over with a page of its own (handTabOver), as the Claude Code panel opens a recent session where
     it was picked, and the tab is named for it from then on; `from` is let go as if its tab had closed; where a tab
     shows only the name its resource carries (before VS Code 1.106), `to` opens in a tab of the same group and the tab
     of `from` closes. A `to` that already has a tab or page in this window comes forward there instead, and from a page
     that has messages `to` opens as it does from any list. */
  async function openRecentHere(from, to, chat) {
    const blankHere = !!chat && !chat.disposed && !chat.hasRows();
    if (!to || to === from || !blankHere || manager.panelOf(to) || chatTabs(to).length) return openSession(to, 'tab');
    const tabs = chatTabs(from);
    if (!tabs.length) return openSession(to, 'tab');
    if (locks.holder(to) && !(await takeOver(to))) return false;
    if (!tabsShowPanelTitles()) {
      const ok = await openSession(to, 'tab', { viewColumn: tabs[0].group.viewColumn });
      if (ok) for (const t of chatTabs(from)) await Promise.resolve(vscode.window.tabGroups.close(t, true)).catch((e) => log(`closing the tab of ${from}: ${(e && e.message) || e}`));
      return ok;
    }
    const took = await handTabOver(from, to, { adopt: false });
    return took === null ? openSession(to, 'tab') : took;
  }
  /* Locks the group the new tab of `id` went into, so that files open in the others (agentTower.chat.lockEditorGroups),
     also before the window's tabs show the tab (src/host/chat-group.js lockChatGroup). */
  async function lockChatGroup(id) {
    await lockGroupOf(vscode, (t) => ap.isChatTab(t), (t) => ap.isChatTab(t) && ap.sessionOfUri(t.input.uri) === id, { log });
  }

  /* A chat tab VS Code restored behind another and has not shown since holds conversation `id` without a page, so the
     conversation is not open yet; restoredTab() says so. loadTab() brings that tab to the front of its group, which
     builds its page and opens the conversation, and resolves whether it opened within LOAD_TAB_MS: a message for it is
     handed over then. */
  const LOAD_TAB_MS = 20000;
  const restoredTab = (id) => !manager.has(id) && chatTabs(id).length > 0;
  /* The conversations of every such tab of this window. */
  const restoredIds = () => [...new Set(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => ap.isChatTab(t))
    .map((t) => ap.sessionOfUri(t.input.uri)).filter((id) => id && !manager.has(id)))];
  async function loadTab(id) {
    if (manager.has(id)) return true;
    const tab = chatTabs(id)[0];
    if (!tab) return false;
    const opened = new Promise((resolve) => {
      let d = null;
      const timer = setTimeout(() => { if (d) d.dispose(); resolve(manager.has(id)); }, LOAD_TAB_MS);
      d = manager.onDidChange(() => { if (manager.has(id)) { clearTimeout(timer); d.dispose(); resolve(true); } });
    });
    await vscode.commands.executeCommand('vscode.openWith', tab.input.uri, ap.VIEW_TYPE, { preview: false, viewColumn: tab.group.viewColumn, preserveFocus: true });
    const ok = await opened;
    log(ok ? `loaded the restored tab of ${id} for a message` : `the restored tab of ${id} did not open its conversation within ${LOAD_TAB_MS / 1000} s`);
    return ok;
  }

  /* The Codex conversations that wait in a tab whose first message is starting a conversation now, by id, with the
     message as their page shows it ({ text }): the one started takes over that tab (startFromStandby, handTabOver). */
  const tabHeirs = new Map();
  /* The conversations given a tab's page this way since the window opened, whose tab keeps the resource of the one
     that waited until it is opened again under its own after a reload (retitleTab). */
  const handedOver = new Set();
  /*
   * Before VS Code 1.106 a chat tab shows only the last part of its resource, so the resource carries the title
   * (agenttower-source uriOf). A conversation's title comes after its tab opened (OpenCode names a new one after its
   * first reply) or changes when it is renamed, so there the tab is opened again under its title: beside itself, where
   * the old one closes, and only while it is in front and the conversation idle. The draft in its box goes along; the
   * conversation stays open throughout. The new tab has a new page, which keeps neither the old one's scroll position
   * nor the blocks opened in it. From 1.106 VS Code shows the title a panel gives on its tab, so a tab with a page is
   * never opened again under its title there: doing that for a tab shown after a reload builds the page a second time and
   * shows two tabs of the conversation side by side for a moment, where the Claude Code panel builds its page once. VS
   * Code does not give a restored custom editor the title its page last gave it, so a tab it restores is put under a
   * resource that carries its title before its page is made: the one it resolves as the window opens by
   * restored-front.js, the ones behind others by restored-names.js. The window tests turn this on only where they check
   * it, since it replaces the page the other steps hold.
   */
  let retitling = !process.env.AGENT_TOWER_CHAT_TEST_CONTROL;
  /* The same for the ask for a token mode that the window's first message puts up (src/host/token-ask.js), which would sit
     over the message box in every picture after the first message of a window (api.test.tokenAsk). */
  let tokenAskOn = !process.env.AGENT_TOWER_CHAT_TEST_CONTROL;
  /* A non-empty message from the sidebar's home page puts the ask up, as a chat page's message does. */
  const raiseTokenAsk = (text) => {
    if (typeof text !== 'string' || !text.trim() || !tokenAskOn || !core || !core.tokenAsk) return;
    try { core.tokenAsk.raise(); } catch (_) { /* the core says what failed */ }
  };
  const READY_WAIT_MS = 5000;
  const renaming = new Set();
  const tabsShowPanelTitles = () => {
    const [major, minor] = String(vscode.version || '').split('.').map(Number);
    return major > 1 || (major === 1 && minor >= 106);
  };
  async function retitleTab(id) {
    const title = titleOf(id);
    const tab = chatTabs(id).find((t) => t.isActive && t.group.isActive);
    const s = manager.snapshot(id);
    if (!retitling || tabsShowPanelTitles() || renaming.has(id) || !title || !tab || !s || s.activity === 'working' || s.activity === 'waiting') return;
    /* A tab handed over keeps the page it was handed over with until a reload gives it a new one anyway (handTabOver). */
    if (handedOver.has(id) && ap.rawSessionOfUri(tab.input.uri) !== id) return;
    if (ap.nameOfUri(tab.input.uri) === ap.tabName(title)) return;
    const chat = [...chats].find((c) => c.conversation && c.conversation.id === id);
    renaming.add(id);
    try {
      /* A tab restored after a reload has a page that reports its bookmarks and keeps its draft only once it is ready;
         taken before that, the new tab would get neither. It is opened again on a later change if the page is not
         ready by then. */
      if (chat && !(await chat.whenReady(READY_WAIT_MS))) { log(`the tab of ${id} is not opened again under its title yet: its page is not ready`); return; }
      if (!chatTabs(id).some((t) => t.isActive && t.group.isActive)) return;
      const draft = chat ? await chat.draftText(1500) : '';
      if (draft) drafts.set(id, draft);
      /* So do its bookmarks, which the new page takes by the records they follow (src/ui/fork-marks.js). */
      if (chat && typeof chat.marksToCarry === 'function') require('./src/ui/fork-marks').hold(id, chat.marksToCarry());
      /* And what its page kept for the conversation in its saved state, which the new page starts from (views-carry.js). */
      if (chat && chat.pageViews) require('./src/ui/views-carry').hold(id, chat.pageViews);
      await vscode.commands.executeCommand('vscode.openWith', ap.uriOf(id, title), ap.VIEW_TYPE, { viewColumn: tab.group.viewColumn, preview: false });
      await vscode.window.tabGroups.close(tab, true);
      log(`reopened the tab of ${id} under its title`);
    } catch (e) {
      log(`opening the tab of ${id} under its title failed: ${(e && e.message) || e}`);
    } finally {
      renaming.delete(id);
    }
  }
  const retitleSoon = (id) => setTimeout(() => { retitleTab(id).catch(() => {}); }, 300);
  subs.push(manager.onDidChange((e) => { if (e && e.sessionId) retitleSoon(e.sessionId); }));
  subs.push(vscode.window.tabGroups.onDidChangeTabs((e) => {
    for (const t of (e && e.changed) || []) if (ap.isChatTab(t) && t.isActive) retitleSoon(ap.sessionOfUri(t.input.uri));
  }));

  /*
   * Replaces a tab restored after a reload whose conversation its program never kept (an engine's notKept error, which
   * Codex gives for one that had no message) with a new conversation of the same engine. The new one is temporary when
   * Agent Tower still has the old one registered as temporary: the error's `temporary` says only how the old one was
   * started, and Keep before its first message took it off Agent Tower's record. This window then registers the new one
   * itself, as no create action answers its id to Agent Tower.
   */
  function replaceNotKept(id, e) {
    const tabs = chatTabs(id);
    const inSidebar = sidebar.current() === id;
    if (!tabs.length && !inSidebar) return;
    log(`${id} was never kept by ${e.engine || 'its program'}; starting a new conversation in its place`);
    setTimeout(async () => {
      try {
        const temp = e.temporary === true && (e.engine ? temporaries.of(e.engine) : temporaries.forId(id)).registered(id);
        const next = await newConversationId({ engine: e.engine || '', temporary: temp, where: inSidebar && !tabs.length ? 'sidebar' : 'tab', waits: true });
        if (next && temp) temporaries.forId(next).answered(next);
        if (next) for (const t of chatTabs(id)) await vscode.window.tabGroups.close(t, true);
      } catch (err) { log(`replacing ${id} failed: ${(err && err.message) || err}`); }
    }, 0);
  }

  /* Starts a conversation and opens its tab, or with `where` 'sidebar' shows it in the sidebar; resolves with its id, or
     '' when either failed. A temporary one's id is returned even if its tab did not open: Agent Tower registers it and
     later deletes it like any closed temporary conversation. */
  /* The agent of a new conversation when nothing names one (New Conversation and the like; src/host/new-engine.js
     chosen): the agent the session list's New bar shows, which the core gives (its newAgent). In a window with no
     session list it is the engine setting's agent; at auto, the agent new-engine.js picks from the programs found,
     looked for once this window has started, again when the engine setting goes back to auto, and before each new
     conversation (until the first look ends, auto names the first agent of that order). While nothing is picked in the
     New bar, the bar shows the agent the settings pick, so the two are one value. The model setting picks no agent.
     The context key NEW_ENGINE has it, so that the editor title bar leaves out its New Codex Conversation button while
     the New Conversation button beside it starts Codex as well. */
  let autoEngine = newEnginePick.ORDER[0];
  const newAgentOf = core && core.newAgent && typeof core.newAgent.now === 'function' ? core.newAgent : null;
  const engineSetting = () => vscode.workspace.getConfiguration(brand.prefix).get('engine');
  const listedEngine = () => { try { return newAgentOf ? newEnginePick.engineOfSource(newAgentOf.now()) : ''; } catch (_) { return ''; } };
  function newEngine() {
    return newEnginePick.chosen({ listed: listedEngine(), setting: engineSetting(), auto: autoEngine });
  }
  const offerDefault = () => {
    if (!newAgentOf) return;
    try { newAgentOf.setDefault(newEnginePick.sourceOf(newEnginePick.chosen({ setting: engineSetting(), auto: autoEngine }))); } catch (_) { /* the bar keeps its own */ }
  };
  const noteNewEngine = () => { Promise.resolve(vscode.commands.executeCommand('setContext', NEW_ENGINE, newEngine())).catch(() => {}); };
  /* The sidebar's empty view follows the agent New Conversation starts. */
  const newEngineMoved = () => {
    noteNewEngine();
    try { sidebar.newEngineChanged(); } catch (_) { /* not made yet */ }
  };
  /* The last look's Promise of the agent it found, for the window tests (autoLook). A look that could not tell, as
     while no conversation host answers, leaves the agent as it was. */
  let looked = Promise.resolve(autoEngine);
  const lookAuto = () => (looked = newEnginePick.pick(backend ? backend.engines() : [])
    .then((id) => {
      if (!id) return autoEngine;
      if (id !== autoEngine) {
        autoEngine = id;
        offerDefault();
        newEngineMoved();
      }
      return id;
    }, () => autoEngine));
  /* Whether the user stopped the conversation host (src/agent-host/stopped.js): with the engines there, none can say
     where its program is until a host runs again, and a look would take each for one with no program. */
  const hostStopped = () => { try { return inHost && require('../src/agent-host/stopped').marked(require('../src/agent-host/dirs').dirs()); } catch (_) { return false; } };
  /* The look for the New bar, at auto alone and not while the user has the host stopped; it gives the agent found. */
  const lookForBar = () => (!newEnginePick.ORDER.includes(String(engineSetting() || 'auto')) && !hostStopped() ? lookAuto() : Promise.resolve(autoEngine));
  /* Which agents' programs are not on this machine, whose New bar icon is grey and which the lists of agents for a new
     conversation leave out, and the dialog that a new conversation of one of them brings up (src/host/agent-install.js):
     looked for the first time the session list draws the agents' icons (listIconsOf), again when a setting that names a
     program or picks the agent changes, when the window gets the focus back, when the core asks as a list of the agents
     for a new conversation opens (newAgent.onDidWantAgents), and before each new conversation the user starts. */
  /* What an agent still needs once it is installed (src/engines/registry.js install.setup): Antigravity signs in, and
     its conversation starts once that terminal has closed; OpenCode connects a model provider when it has none. */
  const setupAfterInstall = async (engine, command) => {
    if (command === `${brand.prefix}.signIn`) {
      const waiting = signedIn(engine);
      if ((await signIn(engine)) === true) await waiting;
      return;
    }
    if (command === `${brand.prefix}.connectProvider`) {
      const creds = await backend.credentials();
      if (Array.isArray(creds) && !creds.some((c) => c && Array.isArray(c.credentials) && c.credentials.length)) await connectProvider();
      return;
    }
    await vscode.commands.executeCommand(command, engine);
  };
  const installs = require('./src/host/agent-install').createAgentInstall({ vscode, engines: () => (backend ? backend.engines() : []), stopped: hostStopped,
    download: fetcher, onAsked: (engine) => usedEngine(engine), log, setup: (engine, command) => setupAfterInstall(engine, command),
    openNew: (engine) => newConversationId({ engine, waits: true, user: true }) });
  subs.push(installs);
  /* An agent installed from here: the New bar's agent, the link over TODO comments and the rows over the lists look
     for it again. */
  subs.push(installs.onDidInstall((engine) => {
    log(`${engineRegistry.labelOf(engine) || engine} was installed`);
    lookForBar();
    try { codexCmds.lookAgain(); } catch (_) { /* not made yet */ }
    programsMoved.fire();
    if (engine === 'opencode') sessionListChanged();
  }));
  /* A conversation the session list starts: the core waits a minute at most for its id (src/session-list.js ACTION_MS),
     and the dialog of an agent not installed waits for the user, who may install the agent meanwhile. Then one that is
     not temporary is answered '' at once, and the core takes the next new conversation of that agent shown here as the
     one started (docs/protocol.md, 'create'); a temporary one waits, as the core registers it by its id alone. */
  /* One a supervisor asks for (`first`, its first message and the supervisor, docs/protocol.md) of an agent a fresh look
     finds not installed is not started: it is kept with that message until the agent is installed from the
     notification that says so, then started, given the message, and the supervisor told (src/host/kept-starts.js). */
  /* A source's create as listCreate() runs it; one in a folder of its own, a supervisor's in the worktree made for it,
     runs at once whatever the agent's install, and answers '' when it could not start: the worktree is taken back
     then, and a start kept for later or run in the background would be in a folder that is gone. */
  const createFor = (engine, opts, run) => (folderHow(opts).folder ? run() : listCreate(engine, !!(opts && opts.temporary === true), run, opts && opts.first));
  const listCreate = (engine, temporary, run, first) => {
    if (first && typeof first.text === 'string' && first.text.trim()) {
      return installs.look([engine]).then(() => {
        if (!installs.missing(engine)) return run();
        keptStarts.keep(engine, first, run);
        return '';
      });
    }
    if (temporary || !installs.missing(engine)) return run();
    Promise.resolve().then(run).catch(() => {});
    return Promise.resolve('');
  };
  const supervisorKeys = require('../src/supervisors/keys');
  const keptStarts = require('./src/host/kept-starts').createKeptStarts({ installs, log, labelOf: (e) => engineRegistry.labelOf(e) || e,
    keyOf: (engine, id) => supervisorKeys.keyOf(engineRegistry.sourceIdOf(engine), id),
    /* The first message goes as the supervisor's own request would deliver it once the conversation started, and the
       supervisor's notice as its other notices go (src/supervisors/service.js tell). */
    deliver: (id, text, engine) => (core && typeof core.deliver === 'function' ? core.deliver({ sourceId: engineRegistry.sourceIdOf(engine), sessionId: id, text })
      : Promise.resolve({ outcome: 'notReceived', reason: "Agent Tower's core is not running in this window" })),
    notify: (s, text) => (core && typeof core.deliver === 'function'
      ? core.deliver({ sourceId: s.sourceId, sessionId: s.sessionId, text: require('./src/notices').withEnd(`${require('../src/supervisors/table').NOTICE_HEAD}, not a message from the user: ${text}`) })
      : Promise.resolve({ outcome: 'notReceived', reason: "Agent Tower's core is not running in this window" })) });
  subs.push(keptStarts);
  offerDefault();
  noteNewEngine();
  /* The first look waits for start() to return: by then every part the engines' contexts read is made, and so is the
     backend. */
  looked = Promise.resolve().then(lookForBar);
  const PROGRAM_SETTINGS = ['engine', 'opencode.path', 'claude.channels', 'codex.channels', 'antigravity.channels'].map((k) => `${brand.prefix}.${k}`);
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => { if (PROGRAM_SETTINGS.some((k) => e.affectsConfiguration(k))) installs.lookAgain(); }));
  /* A program installed or removed outside VS Code is found out once the user is back in the window; one installed from
     VS Code's terminal or with an agent's extension, or by an agent, once a list of the agents opens. Each is a look at a
     few paths per agent. */
  if (typeof vscode.window.onDidChangeWindowState === 'function') subs.push(vscode.window.onDidChangeWindowState((st) => { if (st && st.focused) installs.lookAgain(); }));
  if (newAgentOf && typeof newAgentOf.onDidWantAgents === 'function') subs.push(newAgentOf.onDidWantAgents(() => installs.look()));
  if (newAgentOf) subs.push(newAgentOf.onDidChange(newEngineMoved));
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (!e.affectsConfiguration(`${brand.prefix}.engine`) && !e.affectsConfiguration(`${brand.prefix}.model`)) return;
    if (e.affectsConfiguration(`${brand.prefix}.engine`)) {
      offerDefault();
      /* Setting an agent in the engine setting also picks it in the New bar; at auto the bar's pick stays. */
      const set = String(engineSetting() || 'auto');
      if (newAgentOf && newEnginePick.ORDER.includes(set)) { try { newAgentOf.choose(newEnginePick.sourceOf(set)); } catch (_) { /* the bar keeps its own */ } }
      /* Back at auto, a program may have come or gone since the last look. */
      if (!newEnginePick.ORDER.includes(set)) lookForBar();
    }
    noteNewEngine();
  }));

  /* Whether the conversation the user is starting from a New Conversation entry, in `engine`'s agent, is temporary: yes
     when the session list's hourglass is on and that agent starts temporary conversations here. Taking it turns the
     hourglass off (the core's newAgent.takeTemporary). */
  const takeTemporary = (engine) => {
    if (!newAgentOf || typeof newAgentOf.takeTemporary !== 'function') return false;
    try {
      const t = temporaries.of(engine);
      return t.supported() === true && newAgentOf.takeTemporary(t.sourceId) === true;
    } catch (_) { return false; }
  };
  /* Why `engine`'s program, as the first of this window's channels names it, cannot delete a conversation now, for an
     agent whose program deletes only from some version on (src/engines/registry.js deletesFrom, agy from 1.5.19): the
     registry's word on the version that program prints, which the conversation host runs too for this window's
     conversations. '' when it can; null for an agent this window has no way to find the program of. The version is read
     once for each program file as it is (chat/src/antigravity/program.js). */
  const deleteChannels = {};
  const programFinders = Object.freeze({ antigravity: (c, env) => require('./src/antigravity/program').findAgy({ configured: c.program, channel: c.name, args: c.args, env, home: os.homedir() }) });
  const deleteRefusalHere = (engine) => {
    const d = engineRegistry.byId(engine);
    if (!d || !d.deletes || !d.deletesFrom) return engineRegistry.deleteRefusal(engine, null);
    const find = programFinders[engine];
    if (!find) return null;
    if (!deleteChannels[engine]) deleteChannels[engine] = createChannels({ vscode, section: brand.prefix, engine: { id: engine, label: d.label }, log });
    const c = deleteChannels[engine].channels()[0] || { name: '', program: '', args: [], env: {} };
    let found = null;
    try { found = find(c, { ...process.env, ...(c.env || {}) }); } catch (_) { return engineRegistry.deleteRefusal(engine, false); }
    return engineRegistry.deleteRefusal(engine, found && found.version);
  };
  /* Where `engine`'s agent starts temporary conversations in this window: none while Agent Tower keeps none, or while
     its program cannot delete them, as an agy before 1.5.19 (src/host/engine-source.js temporaryPlacesOf). OpenCode's,
     whose source is this window's own, start where the static list says. */
  const temporaryPlacesOf = (engine) => {
    try {
      if (temporaries.of(engine).supported() !== true) return [];
      const agent = engineAgents.AGENTS.find((a) => a.engine === engine);
      if (agent) return engineSources ? engineSources.temporaryPlacesOf(engine) : [];
      return engineAgents.temporaryPlaces({ engine });
    } catch (_) { return []; }
  };
  /* The agent of a temporary conversation that names none (Open Temporary Conversation): `engine`, the one New
     Conversation starts, when it has temporary conversations; else the first agent of the New bar's order that has
     them, one whose program a look finds here first; '' when none has them. */
  async function temporaryEngine(engine) {
    if (temporaryPlacesOf(engine).length) return engine;
    const can = newEnginePick.ORDER.filter((e) => temporaryPlacesOf(e).length);
    if (can.length > 1) await installs.look(can);
    return can.find((e) => !installs.missing(e)) || can[0] || '';
  }
  /* `user`: one the user starts from a New Conversation entry of this window (a command, Ctrl+N, a page's /new), not one
     the window starts on its own or for the session list; only such a conversation can be made temporary here
     (takeTemporary). `asTemporary`: one the user starts as temporary (Open Temporary Conversation), made temporary here
     as the hourglass would make it, the hourglass left as it is. */
  async function newConversationId({ temporary: temp = false, engine: asked = '', where = 'tab', folder: inFolder = '', model: pickedModel = '', effort: pickedEffort = '',
    threadSource = '', channel = '', standby = false, title: givenTitle = '', waits = false, viewColumn = 0, replaces = '', user = false, keepsOwn = false, background = false, unshown = false, goal = false,
    asTemporary = false } = {}) {
    let s;
    /* `pickedModel` and `pickedEffort`, what a page that starts it picked, such as Codex's home page in the sidebar, or a
       supervisor named: that conversation's alone. Otherwise the router gives it the model and effort of the agent's
       settings of new conversations, or the last ones used (src/engines/start-choice.js). */
    const model = pickedModel;
    const ofModel = model ? engineOfModel(model) : '';
    await oldModelTaken;
    /* A command that names its agent starts that one. */
    if (!asked) await lookAuto();
    const engine = asked || newEngine();
    /* One the user starts, of an agent whose program is not found, waits for the dialog that says how to install it,
       and is not started unless the program is found then. Not one made for a page to show later, nor one opened
       for a supervisor with no tab or behind the tab in front, nor one started in place of another. */
    if (where !== 'none' && !standby && !unshown && !background && !replaces && !(await installs.ready(engine))) return '';
    /* A conversation the hourglass or `asTemporary` makes temporary is registered here, since the session list's create
       did not start it. Where its agent starts no temporary conversation in the sidebar, it opens in a tab. */
    const armed = user === true && !temp && !standby && where !== 'none' && (asTemporary === true || takeTemporary(engine));
    if (armed) {
      temp = true;
      if (!engineAgents.temporaryPlaces({ engine }).includes(where === 'sidebar' ? 'sidebar' : 'tab')) where = 'tab';
    }
    /* `keepsOwn`, a new conversation asked for in the sidebar by the user (New Conversation in the Sidebar and the +,
       Ctrl+N there, the session list's New in sidebar): while the sidebar shows its own page for a new conversation of
       this agent, made with the choices of now and with no message yet (the sidebar's newStandbyOne()), that page is
       the new conversation.
       It is not made again: the view comes forward with it and its box takes the keyboard, the words in it kept, as
       Codex's New chat leaves its own new chat as it is; on a Claude Code page the box is emptied and the mode goes back
       to the one a new conversation starts in (ChatPanel resetMode), as the Claude Code panel's + starts its new
       session on the same page with an empty box in that mode. Not with the hourglass on, whose conversation is a
       temporary one. */
    if (keepsOwn && where === 'sidebar' && !temp) {
      const own = sidebar.newStandbyOne(engine);
      const chat = own ? [...chats].find((c) => !c.disposed && c.conversation && c.conversation.id === own && sidebar.isSidebar(c.panel)) : null;
      if (chat) {
        chat.panel.reveal(chat.panel.viewColumn, false);
        if (engine === 'claude') {
          chat.clearBox();
          chat.resetMode(claudeLaunch.startingMode(claudeSettings(vscode, context.globalState)));
        } else chat.focusInput();
        return own;
      }
    }
    const opts = { engine };
    if (model && ofModel === engine) opts.model = model;
    if (pickedEffort && (!model || ofModel === engine)) opts.effort = pickedEffort;
    /* A new OpenCode conversation, as OpenCode's own interface starts a new session, starts on what was picked last,
       which the router reads: a pick still waiting on a page's list is kept first. */
    if (engine === 'opencode') await settleRecentPicks().catch(() => {});
    /* Codex records which conversations it started as temporary (src/engines/codex/temporary.js); the other engines
       ignore it. */
    if (temp) opts.temporary = true;
    /* What started it, which Codex records with the thread (thread/start threadSource), such as implement_todo for
       Implement with Codex; the other engines ignore it. */
    if (threadSource) opts.threadSource = String(threadSource);
    /* `goal`: one started for a goal, whose thread keeps Codex's goal tools, which a new one has off while Persistent mode
       stands for Goal (the engine's createSession). */
    if (goal === true && engine === 'codex') opts.goal = true;
    /* The channel its caller picked, such as the one picked on the page of the sidebar's conversation that waited for
       this one's first message (startFromStandby). */
    if (channel) opts.channel = String(channel);
    /* `standby`: a Codex conversation for the sidebar's empty view, which has no thread (codexStandby): it gets no
       title record, and one that could not be made is said only in the log, the view showing its home page. */
    if (standby) opts.standby = true;
    /* `waits`: one for the user to type into, as New Conversation makes one. A Codex one waits for its first message with
       no thread, as Codex's page starts the thread with that message (the engine's createSession standby), and is kept
       to open again as it was where VS Code brings its tab back (reopens); that message starts a conversation in its
       place (startFromStandby). A temporary one is started as before, Agent Tower registering it as started. */
    const waiting = waits === true && engine === 'codex' && !temp && !standby;
    if (waiting) { opts.standby = true; opts.reopens = true; }
    /* `replaces`: the one that waited that this one is started in place of, whose record the engine lets go. */
    if (replaces) opts.replaces = String(replaces);
    /* Antigravity's conversation works in the window's other folders too (agy's additionalDirectories). */
    if (engine === 'antigravity') opts.folders = folderPaths();
    if (engine === 'codex') beforeCodex();
    /* The tab opens once the agent has made the conversation, which in a window's first one waits for the agent's
       program to start; the status bar says so meanwhile. */
    /* `inFolder`, a workspace folder its caller picked, such as that of the file Implement with Codex is over. */
    const making = backend.createSession(inFolder || newFolder(engine, vscode.workspace.workspaceFolders, os.homedir()), opts);
    /* `where` 'none' opens it nowhere, for the caller to show: the sidebar's empty view (sidebarStandby), which says
       nothing in the status bar. */
    if (where !== 'none' && typeof vscode.window.withProgress === 'function' && vscode.ProgressLocation) {
      Promise.resolve(vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: agentWords.startingConversation(engine) },
        () => making.catch(() => null))).catch(() => {});
    }
    try { s = await making; } catch (e) {
      /* Where OpenCode can be downloaded, the offer to download it is the one notification that it was not found. */
      const offering = engine === 'opencode' && fetcher.willOffer(e);
      usedEngine(engine, e);
      if (offering || standby) log(`A new conversation could not be started: ${(e && e.message) || e}`);
      /* One whose agent is not installed, as one started for a supervisor with no tab: its notice offers to install it. */
      else if (e && e.notInstalled === true) { log(`A new conversation could not be started: ${e.message}`); installs.tell(engine, e.message); }
      else fail('A new conversation could not be started', e);
      return '';
    }
    usedEngine(engine);
    if (!s || !s.id) { fail('A new conversation could not be started', 'OpenCode returned no session'); return ''; }
    noteVersion();
    /* Why the model or effort set for new conversations, or the model used last, was passed over
       (src/engines/start-choice.js notes): said on its page once it opens, as a grey line. */
    if (Array.isArray(s.startNotes) && s.startNotes.length) startNotes.set(s.id, s.startNotes.slice());
    if (!standby && !waiting) titleRecords.noteCreated(s.id);
    made.set(s.id, s);
    /* `givenTitle`: the name its caller has for it before its agent has one, which its page and the view take as it
       opens, as the one started for the first message of the sidebar's Codex conversation that was renamed while it
       waited (startFromStandby). */
    if (typeof givenTitle === 'string' && plainTitle(givenTitle).trim()) titles.set(s.id, plainTitle(givenTitle));
    if (temp) temporaries.of(engine).starting(s.id);
    if (armed) temporaries.of(engine).register(s.id);
    if (where === 'none') return s.id;
    /* `unshown`, one a supervisor starts with no tab: open here with no page (openSession). */
    if (unshown) return (await openSession(s.id, where, { unshown: true })) ? s.id : '';
    /* Started for the first message of a Codex conversation that waited in a tab (startFromStandby): it takes over that
       tab's page, as in the sidebar, rather than a tab of its own. */
    const heir = where === 'tab' && replaces ? tabHeirs.get(String(replaces)) : null;
    if (heir && (await handTabOver(String(replaces), s.id, heir)) !== null) return s.id;
    /* `viewColumn`, the group its caller picked, as that of the tab of the one it is started in place of. */
    /* `background`, one a supervisor opens: its tab opens behind the one in front (openSession). */
    return (await openSession(s.id, where, Object.assign(viewColumn ? { viewColumn } : {}, background ? { background: true } : {}))) || temp ? s.id : '';
  }
  const newConversation = () => newConversationId({ waits: true, user: true }).then((id) => !!id);

  async function folderConversations() {
    /* As the session list tells a conversation's folder (src/folders.js): real paths, without case on Windows, where
       VS Code writes a drive letter small and Codex gives it as the system spells it. */
    const inHere = folderTest([folder()]);
    /* OpenCode's rows come over ACP while OpenCode runs; otherwise as the conversation links read them
       (openCodeRows), which starts no OpenCode on OpenCode 2. Antigravity's are left out: listing them starts agy. */
    const running = !!backend.info();
    const quiet = engineRegistry.ids((d) => d.listsQuietly);
    const [listed, own] = await Promise.all([backend.listSessions({ engines: running ? [...quiet, 'opencode'] : quiet }),
      running ? [] : openCodeRows('the recent conversations').catch(() => [])]);
    const rows = listed.concat(own.map((r) => ({ ...r, engine: 'opencode' })));
    /* A temporary conversation stays out of these lists as it stays out of the session list, also while it waits to be
       deleted after its tab closed (docs/temporary-conversations.md). */
    return rows.filter((r) => r && r.id && !backend.isChild(r.id) && !temporaries.is(r.id) && (!vscode.workspace.workspaceFolders || inHere(r.cwd)))
      .sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0))
      .map((r) => ({ id: r.id, title: marks.withoutMarks(r.title || '') || '(untitled)', agent: agentWords.agentName(r.engine), at: r.lastActiveAt || 0,
        ...(marks.withoutMarks(r.title || '') ? {} : { untitled: true, engine: r.engine }), ...(Number(r.lastUserAt) > 0 ? { sent: true } : {}),
        ...(r.status === 'waiting' ? { waiting: true } : {}) }));
  }
  /* The recent conversations of the empty page, each marked while it waits for the user, as Claude Code's panel marks it
     Needs input: a question or permission in this window, or one the engine lists as waiting. A conversation with no
     title that the user has not written in is not among them (recent-rows.js). */
  const recentConversations = (except) => folderConversations().then((l) => {
    const here = new Map(manager.list().map((s) => [s.sessionId, s]));
    return recentRows(l, { except, max: 5, sent: (r) => { const s = here.get(r.id); return !!s && Number(s.lastUserAt) > 0; } }).map((r) => {
      const s = here.get(r.id);
      return (s ? asking(s) : r.waiting) ? { ...r, waiting: true } : { ...r, waiting: undefined };
    });
  }).catch(() => []);
  /* The linked working tree of the window folder's repository that holds `cwd`, { name, dir }, or null for a folder of
     the window's own tree. The innermost one, so that a worktree Claude Code made inside the folder
     (.claude/worktrees/<name>) is found; not one that holds the window folder itself. A miss reads the list once more,
     for a worktree made since it was last read (git-info.js keeps it a few seconds). */
  const worktreeGit = createGitInfo();
  /* The folder a Claude Code conversation's last message was written in, as its transcript says (sessions.js
     summarize, which reads the file's head and tail): a worktree it entered, or back where it started once it left;
     '' when there is no transcript yet. */
  function claudeFolderNow(id, cwd) {
    try {
      const S = require('../src/engines/claude/sessions');
      const claude = engineAgents.AGENTS.find((a) => a.engine === 'claude');
      const file = S.transcriptOf(id, { cwd, env: { ...process.env, CLAUDE_CONFIG_DIR: claude.home(process.env, os.homedir()) } });
      const s = file ? S.summarize(file) : null;
      return s && typeof s.cwd === 'string' ? s.cwd : '';
    } catch (_) { return ''; }
  }
  /* The paths are compared as the platform names folders (worktree-in.js): on Windows the transcript's folder and
     git's can differ in the drive letter's case and the separators. */
  /* Whether folder `cwd` is not the workspace's, so that it may be a worktree of its repository (worktreeOf). */
  function outsideFolder(cwd) {
    const home = folder();
    if (!cwd || !home) return false;
    const real = (p) => { try { return fs.realpathSync(p); } catch (_) { return p; } };
    return !sameFolder(real(cwd), real(home));
  }
  async function worktreeOf(cwd) {
    const home = folder();
    if (!cwd || !home) return null;
    const real = (p) => { try { return fs.realpathSync(p); } catch (_) { return p; } };
    if (sameFolder(real(cwd), real(home))) return null;
    const pick = (trees) => worktreeIn(trees, cwd, home, { real });
    const hit = pick(await worktreeGit.worktreesOf(home));
    if (hit) return hit;
    worktreeGit.forget();
    return pick(await worktreeGit.worktreesOf(home));
  }

  /* The Command Palette's Open Conversation; with `where` 'sidebar', the conversation picked opens in the sidebar. */
  async function pickConversation(where = 'tab') {
    let list;
    try { list = await folderConversations(); } catch (e) { fail('The conversations could not be listed', e); return false; }
    if (!list.length) { noticeTime.info(vscode, 'No conversations of this folder yet.'); return false; }
    const when = (ms) => (ms ? new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
    const pick = await vscode.window.showQuickPick(list.map((r) => ({ label: r.title, description: [r.agent, when(r.at)].filter(Boolean).join(' · '), id: r.id })),
      { title: 'Open a conversation', matchOnDescription: true, placeHolder: 'Type to filter by title or agent' });
    return pick ? openSession(pick.id, where) : false;
  }

  const activeTab = () => { const g = vscode.window.tabGroups.activeTabGroup; return g ? g.activeTab : undefined; };
  /* The conversation a command was run on: an id, a chat tab's URI, the chat page's own context menu (its argument
     names the webview), or the chat tab in front. */
  const conversationOf = (arg) => {
    if (typeof arg === 'string') return arg;
    if (arg instanceof vscode.Uri) return ap.sessionOfUri(arg);
    if (arg && typeof arg.id === 'string' && !arg.group) return arg.id;
    if (arg !== undefined && !(arg && arg.webview === ap.VIEW_TYPE)) return '';
    const tab = activeTab();
    return ap.isChatTab(tab) ? ap.sessionOfUri(tab.input.uri) : '';
  };
  const titleRecords = createTitleRecords({ dir: (id) => planDirOf(id), log });
  /* Titles of conversations that are not open here: from OpenCode's session list, or the last one each had while open here. */
  const titles = new Map();
  subs.push(manager.onDidChange((e) => { const s = e && manager.snapshot(e.sessionId); if (s && s.named) titles.set(s.sessionId, s.title); }));
  /* The title of a conversation as this window knows it: its own once it has one, else the list's or the last it had
     here, else the one this extension last recorded beside its plan (src/host/title-record.js). */
  const recordedTitle = (id) => { try { const r = titleRecords.read(id); return r && r.title ? plainTitle(r.title) : ''; } catch (_) { return ''; } };
  const titleOf = (id) => { const s = manager.snapshot(id); return (s && s.named && s.title) || titles.get(id) || recordedTitle(id) || ''; };
  /* Where another program has a Claude Code or Codex conversation open, as its list last said: for refusing its
     rename requests (src/host/retitle.js). */
  const openedElsewhere = new Map();
  /* Set further down: names the chat tabs restored behind others by the titles just learned. */
  let titlesLearned = () => {};
  /* Claude Code's and Codex's rows as their list read them (src/host/engine-source.js noted). */
  const noteRows = (rows) => {
    const list = (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.id === 'string' && r.id);
    for (const r of list) if (typeof r.title === 'string' && r.title.trim()) titles.set(r.id, r.title);
    for (const r of list) {
      const e = Array.isArray(r.elsewhere) ? r.elsewhere.find((x) => x && typeof x.label === 'string' && x.label) : null;
      if (e) openedElsewhere.set(r.id, e.label); else openedElsewhere.delete(r.id);
    }
    manager.update(list.map((r) => ({ id: r.id, title: r.title, lastReplyAt: r.lastReplyAt, lastActiveAt: r.lastActiveAt })));
    editor.retitleFailed();
    titlesLearned();
  };
  const chatTabs = (id) => vscode.window.tabGroups.all.flatMap((g) => g.tabs)
    .filter((t) => ap.isChatTab(t) && ap.sessionOfUri(t.input.uri) === id);
  let offerOfficialTabs = () => Promise.resolve(null);
  let officialHere = async () => false;
  /* Conversations VS Code reopened in Claude Code's panel or Codex's page, offered once to be moved here, and once more
     after the extensions Agent Tower replaces have gone (src/host/official-tabs.js). Claude Code's panel processes are
     those of this extension host it started. One offer waits for the one before it, so that the command run while the
     start's offer is under way does not ask about the same tabs a second time over it. */
  {
    const claudeSessions = require('../src/engines/claude/sessions');
    const oldExtensions = require('../src/old-extensions');
    const claudeProcs = require('../src/engines/claude/processes');
    /* Windows gives a process's parent only from a PowerShell run (sessions.js windowsAncestry), so there the panel's
       processes are read once a table that has them has come in (ready()). */
    const winAncestry = process.platform === 'win32' ? claudeSessions.windowsAncestry() : null;
    const fromHere = (pid) => claudeProcs.descendsFrom(pid, [process.pid], winAncestry ? { parent: (q) => winAncestry.parentOf(q) || 0 } : {});
    const panelOnes = () => [...claudeSessions.openProcesses()].flatMap(([sessionId, list]) => list.filter((p) => p.entrypoint === 'claude-vscode' && !p.machine)
      .map((p) => ({ sessionId, pid: p.pid, busy: p.status === 'busy' })));
    const panelProcesses = () => panelOnes().filter((p) => fromHere(p.pid));
    /* Waits until every panel process has a known parent, which after a failed run is none for each, or
       OFFICIAL_TABS_PARENTS_MS is over. A process that started after a table was read is not in it, so the wait goes on
       for the next table. */
    const ready = async () => {
      if (!winAncestry) return;
      const from = Date.now();
      const unknown = () => panelOnes().filter((p) => winAncestry.parentOf(p.pid) === undefined).length;
      let left = unknown();
      if (!left) return;
      let tables = 0;
      while (left && Date.now() - from < OFFICIAL_TABS_PARENTS_MS) {
        await new Promise((resolve) => {
          let sub = null;
          const timer = setTimeout(() => { if (sub) sub.dispose(); resolve(); }, Math.max(0, OFFICIAL_TABS_PARENTS_MS - (Date.now() - from)));
          sub = winAncestry.onTable(() => { tables++; clearTimeout(timer); sub.dispose(); resolve(); });
        });
        left = unknown();
      }
      const all = panelOnes();
      log(`official tabs: waited ${Date.now() - from} ms and ${tables} reading(s) of the processes for the parents of Claude Code's panel processes; `
        + `${all.filter((p) => (winAncestry.parentOf(p.pid) || 0) > 0).length} of ${all.length} known, ${all.filter((p) => fromHere(p.pid)).length} of this window`);
    };
    const known = async (id) => { for (let i = 0; i < OFFICIAL_TABS_KNOWN_TRIES && !backend.engineOf(id); i++) await new Promise((r) => setTimeout(r, 500)); };
    const titled = (title) => [...titles].filter(([id, t]) => t.trim() === title && backend.engineOf(id) === 'claude').map(([id]) => id);
    /* A Claude Code conversation no message was sent in has no transcript and no record in Agent Tower's list. A Codex
       tab that names its conversation has a record: Codex's page starts the thread with the first message. */
    const hasRecord = (engine, id) => engine !== 'claude' || !!backend.engineOf(id) || !!claudeSessions.transcriptOf(id);
    const moving = { vscode, log, panelProcesses, alive: claudeProcs.isAlive, end: (pid) => process.kill(pid, 'SIGTERM'), titleOf, titled,
      chatTabs, open: async (id, viewColumn) => { await known(id); return openSession(id, 'tab', { viewColumn }); }, state: context.workspaceState,
      hasRecord, openNew: async (engine, viewColumn) => !!(await newConversationId({ engine, waits: true, viewColumn })), ready };
    const oldInstalled = () => oldExtensions.found(vscode.extensions.all).length > 0;
    /* Whether Agent Tower's first gather on this machine ran while they were installed (src/switchover/state.js). */
    const oldBefore = () => { try { return require('../src/switchover/state').read().gathers.some((g) => g && g.final === false); } catch (_) { return false; } };
    let offering = Promise.resolve(null);
    offerOfficialTabs = (force = false) => {
      const run = () => officialTabs.offer({ ...moving, state: context.workspaceState, oldInstalled, oldBefore, force })
        .catch((e) => { log(`official tabs: ${(e && e.message) || e}`); return null; });
      offering = offering.then(run, run);
      return offering;
    };
    /* A conversation an official tab of this window holds, as one VS Code restored from before Agent Tower: that tab
       comes to the front, and a notification offers to move the conversation here. Resolves whether there was one. */
    officialHere = async (id) => {
      await ready();
      const t = officialTabs.tabOf(vscode, id, moving);
      if (!t) return false;
      const front = await officialTabs.bringForward(vscode, t).catch((e) => { log(`bringing the tab of ${id} forward failed: ${(e && e.message) || e}`); return false; });
      log(`${id} is open in ${t.engine === 'codex' ? 'Codex\'s page' : 'Claude Code\'s panel'} in this window${front ? ', brought to the front' : ', which did not come to the front'}`);
      Promise.resolve(noticeTime.info(vscode, officialTabs.moveText(t, titleOf(id) || t.label), officialTabs.MOVE))
        .then((pick) => (pick === officialTabs.MOVE ? officialTabs.moveOne(id, moving).then((ok) => log(`moved ${id} to Agent Tower's chat page: ${ok ? 'opened' : 'not opened'}`)) : null))
        .catch((e) => log(`moving ${id} here failed: ${(e && e.message) || e}`));
      return true;
    };
    const timer = setTimeout(() => offerOfficialTabs(), OFFICIAL_TABS_MS);
    subs.push({ dispose: () => clearTimeout(timer) });
  }
  /* The conversations marked unread from their tab or page (src/host/unread-marks.js). */
  const unreadMarks = unreading.createUnreadMarks({ front: () => { const tab = activeTab(); return ap.isChatTab(tab) ? ap.sessionOfUri(tab.input.uri) || '' : ''; } });
  subs.push(unreadMarks, vscode.window.tabGroups.onDidChangeTabs(() => unreadMarks.tabsChanged()),
    manager.onDidChange((e) => { if (e && e.sessionId && !manager.has(e.sessionId)) unreadMarks.forget(e.sessionId); }));
  if (typeof vscode.window.tabGroups.onDidChangeTabGroups === 'function') subs.push(vscode.window.tabGroups.onDidChangeTabGroups(() => unreadMarks.tabsChanged()));
  /* The session list's Mark as Read and Mark as Unread, and its seeing the conversation in front, for the conversations
     open here: read clears the reply nobody had looked at and the tab's mark, unread puts the envelope on the tab. */
  const seenInList = (ids, seen) => {
    for (const id of Array.isArray(ids) ? ids : []) {
      if (typeof id !== 'string') continue;
      if (seen) unseenRecord.note(id, false);
      if (!manager.has(id)) continue;
      if (seen) { manager.seen(id); unreadMarks.clear(id); } else unreadMarks.mark(id);
    }
  };

  /* A chat tab's icon shows what its conversation is doing, a wait too for a question in its plan
     (src/host/plan-asks.js), and an envelope after its title marks a reply the user has not read yet. */
  /* Each agent's tab icons: its letter icon, drawn for each state (src/host/logo.js). */
  const iconSetOf = tabIconSets({ extensionPath: context.extensionPath, storageDir: context.globalStorageUri.fsPath, uri: (f) => vscode.Uri.file(f) });
  /* The icons of each agent's rows in the session list: its tab icons, and while its program is not found
     (installs.missing) the grey one too, which the New bar's agent button and its menu draw (docs/protocol.md rowIcons
     `missing`). */
  const missingIconOf = missingIconSets({ storageDir: context.globalStorageUri.fsPath, uri: (f) => vscode.Uri.file(f) });
  const withMissing = new Map();
  const listIconsOf = (engine) => {
    installs.lookOnce();
    const set = iconSetOf(engine);
    const grey = set && installs.missing(engine) ? missingIconOf(engine) : null;
    if (!grey) return set;
    if (!withMissing.has(engine)) withMissing.set(engine, { ...set, missing: grey });
    return withMissing.get(engine);
  };
  /* Conversations whose tab the window tests draw as another agent's (api.test.drawTabAs), as their fake backend's
     conversations are all OpenCode's. */
  const tabsDrawnAs = new Map();
  /* Whether the program of conversation `id`, open in this window, runs now, or null (src/host/program-runs.js). */
  const programRunsHere = (id) => programRunsOf(manager, id);
  /* The tab icon of conversation `s.sessionId` for `activity`: the icons of its agent, the one this window's router gave it
     to, or failing that the one `s.engine` names (a tab whose conversation the background process has, or whose resume
     failed, named by that failure: the router of a window that reloaded has not given such a one out); none for an
     agent not known. Filled while the conversation's program runs, whether or not a tab shows it; framed once it has
     stopped (programRunsHere false), as Claude Code's claude process leaves after a while idle with its tab still open,
     and for `s.running` false, a tab whose conversation did not open. A tab whose conversation the background process
     has is drawn as it runs there. */
  const iconFor = (activity, s) => {
    const id = s && s.sessionId;
    const set = iconSetOf((id && (tabsDrawnAs.get(id) || backend.engineOf(id))) || (s && typeof s.engine === 'string' && s.engine) || '');
    if (!set) return undefined;
    /* A reply nobody has read is marked in the tab's title (label), not on its icon. A supervisor's tab has the
       supervisor's icon of its state, a gold crown in place of the letter. */
    const state = tabStateOf(dotOf(activity, planAsks.asks(s)), { running: s && s.running, programRuns: id ? programRunsHere(id) : null });
    return set[id && supervisorMarks.has(id) ? stewardOf(state) : state];
  };
  let link = null;
  const interruptedNotice = 'Closing or reloading the window stopped a turn that was running in this conversation. Send your message again to continue.';
  /* The chat tabs handed over to the conversation started for their first message (handTabOver), kept over a reload:
     VS Code brings such a tab back under the resource of the one that waited, which names the one started for it
     (agenttower-source heirs). A pair goes once no tab of this window has that resource any more: the tab closed, or,
     before VS Code 1.106, it was opened again under its own (retitleTab). */
  const HEIRS_KEY = 'agentTower.chat.tabHeirs';
  const heirsMemo = context.workspaceState && typeof context.workspaceState.get === 'function' ? context.workspaceState : null;
  const keepHeirs = () => { if (heirsMemo) Promise.resolve(heirsMemo.update(HEIRS_KEY, ap.heirs.list().length ? ap.heirs.list() : undefined)).catch(() => {}); };
  if (heirsMemo) ap.heirs.load(heirsMemo.get(HEIRS_KEY, []));
  subs.push(vscode.window.tabGroups.onDidChangeTabs((e) => {
    if (!e || !e.closed || !e.closed.length || !ap.heirs.list().length) return;
    const open = new Set(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => ap.isChatTab(t)).map((t) => ap.rawSessionOfUri(t.input.uri)));
    const gone = ap.heirs.list().filter(([from]) => !open.has(from));
    for (const [from] of gone) ap.heirs.drop(from);
    if (gone.length) keepHeirs();
  }));
  const editor = new ChatEditorProvider({
    manager,
    show,
    /* A tab VS Code restored is put under a resource that carries its title before its page is made
       (src/host/restored-front.js). */
    renameRestored: (uri, keep, readState) => restoredFront.take(uri, keep, readState),
    openingStage: (id) => openingStages.get(id) || '',
    openingLook: (id) => openingLook(id),
    /* A new conversation's page, with no message yet, may give its tab to one picked in its Recent sessions
       (openRecentHere). */
    blank: (entry) => !!(entry && entry.conversation) && !hasMessages(entry.conversation.saved),
    reopened: (id) => {
      if (interrupted.take(id)) tell(interruptedNotice);
      const left = unsent.take(id);
      /* The editor builds the tab's chat page right after this call, in the same task; sent after that, each message
         is on the page from the start of its turn. */
      if (left.length) setImmediate(() => { if (manager.has(id)) resendUnsent(id, left); });
    },
    /* A tab taking up a conversation this window opened with no page (openUnshown below) draws what it did since it
       opened too. In the conversation host its history is read again, which the host keeps whole, and the events that
       come from here until the page is made are kept for it: the events kept for a first page stop after a while
       (src/host/late-events.js). In the window an engine gives again the history it opened with, so its events have
       been kept since it opened. */
    refresh: async (id, entry) => {
      if (!backend.usesHost) return;
      const conv = entry.conversation;
      const { events, took } = await historyFrom(conv);
      if (typeof conv.takeLate === 'function') conv.takeLate();
      conv.saved = historyFor([...events, ...took()]);
      require('./src/host/late-events').keepLate(conv);
    },
    focus: (id) => { if (link) link.focus(id); },
    busy: (id) => takeOver(id),
    ownWindow: (id) => locks.ownWindow(id),
    /* A tab whose conversation another window has opens once that window lets go of it, and every tab that could not
       open its conversation, or is stuck opening it, tries again once each time the window reaches the conversation
       host (a new one after a handover, or the same one again). */
    holderOf: (id) => locks.holder(id),
    onReconnect: (fn) => backend.onDidReconnect(fn),
    heldPage: (panel, held) => showHeld(panel, held),
    /* The engine says when another program lets go of a conversation it refused to open for that reason. */
    onReleased: (id, fn) => backend.onDidChangeSessions((e) => { if (e && e.sessionId === id && e.released === true) fn(); }),
    /* And when that program changes it meanwhile, for the tab's history page to read it again. */
    onHeldChanged: (id, fn) => backend.onDidChangeSessions((e) => { if (e && e.sessionId === id && e.released !== true) fn(); }),
    ...(hostLetGo ? { watchBackground: (id, on) => hostLetGo.watch(id, on), backgroundHistory: (id) => hostLetGo.history(id),
      backgroundAnswer: (id, method, params) => hostLetGo.answer(id, method, params), backgroundAct: (id, method, params) => hostLetGo.act(id, method, params),
      backgroundTakes: (id) => hostLetGo.takes(id), backgroundLater: (id, text, extra) => sendLater(id, text, extra) } : {}),
    engineOf: (id) => backend.engineOf(id),
    /* A tab that found no OpenCode, or one too old that the path setting does not name, offers to download it, where a
       download is published; the download then opens it (refound()), and the page leaves out the sentence that names
       the download command. */
    failAction: (id, f, r) => {
      /* One an earlier background process still has open: its button ends that process, once the user confirms. */
      if (f && f.code === 'leaseHeld') {
        return require('./src/host/held-host').actionFor({ vscode, endHeld: (p) => backend.endHeldHost(p), titleOf: (x) => tabTitle(marks.withoutMarks(restoredTitleOf(x))),
          reopen: (x) => editor.reopen(x), log }, id, r);
      }
      if (!f) return null;
      if (reopensAfterDownload(f) && fetcher.available() && !(f.code === 'tooOld' && openCodeConfigured())) {
        const { DOWNLOAD_HINT } = require('./src/opencode/server');
        return { label: DOWNLOAD_BUTTON, text: String((r && r.error) || '').replace(` ${DOWNLOAD_HINT}`, ''), run: () => fetcher.run() };
      }
      /* One whose agent is not installed (the engine's error marks it notInstalled, never for a program a channel names
         that is not there): Install offers to install it, and the tabs of that agent that could not open their
         conversations for it open them once it is found. */
      const step = f.notInstalled === true ? stepOf(f.engine) : null;
      if (!step) return null;
      return { label: `Install ${step.name}`, text: String((r && r.error) || ''),
        run: () => installs.offer(f.engine, { then: () => editor.reopenFailed((x) => x.notInstalled === true && x.engine === f.engine) }) };
    },
    label: (s) => {
      const t = marks.withMarks(s.title, { unseen: s.unseen || unreadMarks.has(s.sessionId), envelope: envelope.envelope(vscode) });
      return dressTitle(s.sessionId, t);
    },
    /* As a restored tab is named (restoredTitleOf): a list or record read before the conversation's own title says
       New conversation, which is not put on the tab. */
    knownTitle: (id) => restoredTitleOf(id),
    titleOf: (id) => {
      /* Without the marks a title kept by an earlier build may carry, such as the crown it put after a supervisor's. */
      const t = tabTitle(marks.withoutMarks(restoredTitleOf(id)));
      if (!t) return t;
      return dressTitle(id, t);
    },
    iconFor,
    /* How long after its close a temporary conversation is deleted, for the bar at the top of its page; 0 for one that
       is not temporary. The minutes are the session list's (src/session-list-host.js tempMinutes). */
    temporaryMinutes: (id) => {
      if (!temporaries.is(id)) return 0;
      const v = Number(vscode.workspace.getConfiguration('agentTower.temporaryConversations').get('deleteAfterMinutes', 10));
      return Number.isFinite(v) ? Math.max(1, Math.min(1440, Math.floor(v))) : 10;
    },
    /* While no turn runs, a change to the conversation's plan brings no event of the conversation; the plan bar's
       summary of it does, so the tab follows that too. */
    onDidChangeLook: (fn, id) => {
      const theme = envelope.onEnvelopeChange(vscode, fn), temp = temporaries.onDidChange(() => fn()), steward = supervisorMarks.onDidChange(() => fn());
      const alarm = alarms.onDidChange(() => fn());
      const plan = planBar.follow(id, () => fn());
      const unread = unreadMarks.onDidChange((e) => { if (!id || e.sessionId === id) fn(); });
      /* Its program starting or stopping (programRunsHere), which its engine tells as a change of its sessions. */
      const program = backend.onDidChangeSessions((e) => { if (!id || !e || !e.sessionId || e.sessionId === id) fn(); });
      return { dispose: () => { theme.dispose(); temp.dispose(); alarm.dispose(); steward.dispose(); plan.dispose(); unread.dispose(); program.dispose(); } };
    },
    log,
  });
  gate.useEditor(editor);
  subs.push({ dispose: () => editor.dispose() });
  /* The history list of the chat pages (src/host/history-list.js): the session list's rows; a pick opens the
     conversation as a chat page does, in the sidebar for the sidebar's page. */
  const history = historyList.createHistoryList({ core, ownId: () => ap.ID, openChat: (id, where) => openSession(id, where, { fromList: true }), log });
  subs.push(history);
  /* The sidebar's empty view as a new conversation's page, as Claude Code's panel has its sidebar, while New
     Conversation starts Claude Code or Codex. A Claude Code one is made with no program, which Claude Code's engine
     starts with the first message, and its page waits for the user before starting it (ChatPanel waitToStart). A Codex
     one is made with no thread (the engine's createSession opts.standby), as Codex's thread/start takes no id of ours
     and runs the MCP servers of config.toml for each thread it starts: its first message starts a conversation of its
     own, which takes the view (startFromStandby). key() names the agent, model and folder it starts with, and for
     Claude Code the mode the window's setting starts new conversations in (claude.initialPermissionMode, not the mode
     used last, which a pick on the view's own page changes), so that one made with other choices is not shown again, as
     the Claude Code panel's new conversation follows that setting; '' while the view draws its home page instead,
     OpenCode's, as OpenCode makes a conversation only by starting its program and lists it from then on. start(kept)
     resolves { id, key, at, startsAnew?, picks? }: for Claude Code `kept` itself while it was made with the current
     choices and the engine still keeps it as made (STANDBY_KEEP_MS), else a new one; for Codex always a new one, as one
     let go of has nothing to open again, which while `kept` was made with the current choices takes over what was
     picked on its page and the draft left in its box (codexStandby), as a Claude Code one has them after a reload; null
     when none starts, and for Codex while it needs a sign-in, so that the view shows its home page, which is then
     Codex's sign-in page. */
  const STANDBY_KEEP_MS = require('../src/engines/unsent-ids').MAX_AGE_MS / 2;
  const standbyEngines = engineRegistry.ids((d) => d.standby);
  const sidebarStandby = {
    /* The agent New Conversation starts; the empty view shows that agent's opening block while the conversation is
       made. */
    engine: () => newEngine(),
    key: () => {
      const e = newEngine();
      if (!standbyEngines.includes(e)) return '';
      const fixed = newOf(e);
      const choices = [e, fixed.newModel, fixed.newEffort, newFolder(e, vscode.workspace.workspaceFolders, os.homedir())];
      if (e === 'claude') choices.push(String(vscode.workspace.getConfiguration(brand.prefix).get('claude.initialPermissionMode') || ''));
      return JSON.stringify(choices);
    },
    start: async (kept) => {
      await lookAuto();
      const key = sidebarStandby.key();
      if (!key) return null;
      const recent = !!kept && kept.key === key && typeof kept.id === 'string' && !!kept.id && Date.now() - Number(kept.at || 0) < STANDBY_KEEP_MS;
      if (newEngine() === 'codex') return codexStandby(key, recent && kept.startsAnew === true ? kept : null);
      if (recent) return kept;
      const id = await newConversationId({ engine: 'claude', where: 'none' });
      return id ? { id, key, at: Date.now() } : null;
    },
  };
  /* The Codex conversation of the sidebar's empty view, made as New Conversation would make one, with nothing said in
     the status bar; null while Codex wants a sign-in, or when none could be made. With `was`, the one made for the
     view before (as before a reload), it takes the model, effort, plan mode and channel picked on that one's page
     (the sidebar's noteStandbyPicks, which hears each pick on this one's page) and the draft its box held (the record
     of drafts, src/host/kept-drafts.js, which its page then gets as any page does). */
  async function codexStandby(key, was = null) {
    const e = backend.engine('codex');
    try {
      /* With the conversation host, signInState comes with the host's hello and answers through a connection: the view
         connects first, as making the conversation would. */
      if (e && typeof e.connect === 'function') await e.connect();
      if (e && typeof e.signInState === 'function' && (await e.signInState({})).needed === true) return null;
    } catch (err) { log(`whether Codex is signed in, for the sidebar's new conversation: ${(err && err.message) || err}`); }
    const picks = was && was.picks && typeof was.picks === 'object' ? was.picks : {};
    const given = typeof picks.model === 'string' && /^codex\/\S+$/.test(picks.model)
      ? { model: picks.model, ...(typeof picks.effort === 'string' && picks.effort ? { effort: picks.effort } : {}) } : {};
    const id = await newConversationId({ engine: 'codex', where: 'none', standby: true, ...given,
      ...(typeof picks.channel === 'string' && picks.channel ? { channel: picks.channel } : {}) });
    if (!id) return null;
    const conv = made.get(id);
    if (typeof picks.name === 'string' && plainTitle(picks.name).trim()) { standbyNames.set(id, plainTitle(picks.name)); titles.set(id, plainTitle(picks.name)); }
    if (conv && picks.plan === true && typeof conv.setOption === 'function') {
      await Promise.resolve(conv.setOption('collaborationMode', 'plan')).catch((err) => log(`plan mode for the sidebar's new conversation: ${(err && err.message) || err}`));
    }
    if (was && was.id !== id) {
      const draft = draftRecord.get(was.id);
      if (draft) { draftRecord.set(id, draft); draftRecord.set(was.id, ''); }
    }
    if (conv && typeof conv.on === 'function') {
      conv.on((ev) => { if (ev && ev.type === 'options') sidebar.noteStandbyPicks(id, standbyPicks(conv)); });
    }
    const now = conv ? standbyPicks(conv) : {};
    return { id, key, at: Date.now(), startsAnew: true, ...(Object.keys(now).length ? { picks: now } : {}) };
  }
  /* The names given to the sidebar's Codex conversations that wait (nameStandby), by id. */
  const standbyNames = new Map();
  /* Whether conversation `id` is the sidebar's Codex one that waits for its first message, which has no thread. */
  const standsByHere = (id) => {
    const e = manager.get(id);
    const c = e && e.conversation;
    try { return !!c && typeof c.standsBy === 'function' && c.standsBy() === true; } catch (_) { return false; }
  };
  /* Renames the sidebar's Codex conversation that waits, as Claude Code's /rename names the conversation of its new
     conversation page and says so in a line: the view's title takes the name, which is kept with it for the view after
     a reload, and the one its first message starts is given it (startFromStandby). */
  function nameStandby(id, title) {
    const plain = plainTitle(title);
    if (!plain.trim()) return;
    standbyNames.set(id, plain);
    titles.set(id, plain);
    const p = manager.panelOf(id);
    if (p) { try { p.title = plain; } catch (_) { /* closed */ } }
    lineIn(id, `Chat renamed to: ${plain}`);
    const e = manager.get(id);
    if (e && e.conversation) sidebar.noteStandbyPicks(id, standbyPicks(e.conversation));
  }
  /* What is picked on the page of the sidebar's Codex conversation that waits: { model?, effort?, plan?, channel?,
     name? }, `name` the one it was given (nameStandby). */
  function standbyPicks(conv) {
    let options = [];
    try { options = conv.options() || []; } catch (_) { options = []; }
    const value = (k) => { const o = options.find((x) => x && x.id === k); return o ? String(o.value || '') : ''; };
    let model = '';
    try { model = String(conv.getModel() || ''); } catch (_) { model = ''; }
    const out = {};
    if (model) out.model = model;
    if (value('effort')) out.effort = value('effort');
    if (value('collaborationMode') === 'plan') out.plan = true;
    if (value('channel')) out.channel = value('channel');
    if (standbyNames.has(conv.id)) out.name = standbyNames.get(conv.id);
    return out;
  }
  /* The first message of a Codex conversation that waits, the sidebar's (codexStandby) or one New Conversation made
     (newConversationId `waits`), or a goal set on its page: a conversation of its own is started in its place, in its
     folder and channel, with the model, effort, approval mode and plan mode picked on its page (the engine keeps an
     approval mode and memory switches picked there for the next new conversation too), and is sent the message with what
     goes with it, or given the goal. It takes over the page the message was typed on, as a Claude Code conversation's
     first message leaves its page where it is, which lets the one that waited go: in the sidebar the view's (the
     sidebar's inPlaceOf), in a tab the tab's (handTabOver), the tab naming it from then on; where a tab shows only the
     name its resource carries (before VS Code 1.106) it opens in a tab of the same group, and the tabs of the one that
     waited close. Resolves whether it started. */
  async function startFromStandby(id, { text = '', extra = {}, goal = false } = {}) {
    const e = manager.get(id);
    const conv = e && e.conversation;
    if (!conv) return false;
    /* The name it was given on its page, which the one started for it takes, as the user's, from the start: the page
       heads the message it shows as it sends by that name, as it heads the one started for it once that one takes the
       page over, and never by the message's words. */
    const name = standbyNames.get(id) || '';
    if (name) for (const c of pagesOf(id)) c.dispatch({ type: 'title', title: name });
    let options = [];
    try { options = conv.options() || []; } catch (_) { options = []; }
    const value = (k) => { const o = options.find((x) => x && x.id === k); return o ? String(o.value || '') : ''; };
    let model = '';
    try { model = String(conv.getModel() || ''); } catch (_) { model = ''; }
    const tabs = sidebar.current() === id ? [] : chatTabs(id);
    const inTab = tabs.length ? { where: 'tab', viewColumn: tabs[0].group.viewColumn } : {};
    /* A goal's words are not shown as a message: the goal is. */
    const shownText = goal === true ? '' : text;
    if (!tabs.length) sidebar.inPlaceOf(id, { text: shownText });
    /* In a tab the one started takes over the tab's page (newConversationId's `replaces`, handTabOver), where VS Code
       shows the title a page gives its tab: before 1.106 a tab shows only the name its resource carries, which the tab
       of the one that waited would keep, so the one started gets a tab of its own there. */
    else if (tabsShowPanelTitles()) tabHeirs.set(id, { text: shownText });
    let next = '';
    try {
      next = await codexCmds.startInSidebar({ engine: 'codex', text, folder: conv.cwd || '', model, effort: value('effort'), mode: value('mode'),
        plan: value('collaborationMode') === 'plan', channel: value('channel'), goal: goal === true, extra: extra && typeof extra === 'object' ? extra : {}, name, replaces: id, ...inTab });
    } finally {
      if (!tabs.length) sidebar.inPlaceOf(null);
      tabHeirs.delete(id);
    }
    /* Its tabs close once the one started has a tab of its own; a tab handed over names that one now (chatTabs). */
    if (next && tabs.length) {
      for (const t of chatTabs(id)) await Promise.resolve(vscode.window.tabGroups.close(t, true)).catch((err) => log(`closing the tab of ${id}: ${(err && err.message) || err}`));
    }
    /* Recorded as the user's name for it, and given to Codex once more, should Codex not have kept the one its first
       message gave it. */
    if (next && name) {
      standbyNames.delete(id);
      try { await titleRecords.rename(next, name, { by: 'user' }, renameConversation); } catch (err) { log(`naming ${next} as its page asked: ${(err && err.message) || err}`); }
    }
    return !!next;
  }
  /* Conversation `to`, started for the first message `text` of `from`, which waits in a tab, takes over that tab's page
     (the chat editor's handOver), the tab naming `to` from then on (agenttower-source heirs, kept over a reload):
     true once it has, false when it did not open there (the tab says why), null when no tab here shows `from`. */
  async function handTabOver(from, to, { text = '', adopt = true } = {}) {
    ap.heirs.set(from, to);
    handedOver.add(to);
    let took = null;
    try { took = await editor.handOver(from, to, { text, adopt }); } catch (e) { log(`handing the tab of ${from} over to ${to} failed: ${(e && e.stack) || e}`); took = null; }
    if (took === null) { ap.heirs.drop(from); handedOver.delete(to); }
    keepHeirs();
    return took;
  }
  /* What a conversation started from the sidebar's home page of `engine` begins with, for its box's mode and model
     buttons (src/host/home-starts.js): the mode its new conversation page starts in, OpenCode's by
     agentTower.chat.opencode.askPermissions (runsUnasked) and Claude Code's by its settings, and the model the router
     would start it on (src/engines/start-choice.js pick, with the settings of its new conversations and what was used
     last), among the models the agent lists, OpenCode's as its pages show them (visibleModels). */
  async function homeStartsOf(engine) {
    let bypass = false;
    try { bypass = engine === 'opencode' && runsUnasked(); } catch (_) { bypass = false; }
    let claudeMode = 'default';
    try { if (engine === 'claude') claudeMode = claudeLaunch.startingMode(claudeSettings(vscode, context.globalState)) || 'default'; } catch (_) { claudeMode = 'default'; }
    const mode = homeStarts.modesOf(engine, { claudeMode, bypass });
    let listed = [];
    try { listed = await backend.listModels(); } catch (_) { listed = []; }
    let mine = (Array.isArray(listed) ? listed : []).filter((m) => engineOfModel(m) === engine);
    const fixed = newOf(engine);
    let kept = { model: '', efforts: {} };
    try { kept = startKept.read(engine); } catch (_) { /* nothing kept */ }
    let chosen = '';
    try { chosen = startChoice.pick({ engine, asked: { model: '', effort: '' }, fixed: { model: fixed.newModel, effort: fixed.newEffort }, kept, models: mine }).model || ''; } catch (_) { chosen = ''; }
    if (engine === 'opencode') mine = visibleModels(mine, String(vscode.workspace.getConfiguration(brand.prefix).get('openCodeModels') || 'auto'), chosen);
    return { mode, model: homeStarts.modelsOf(engine, mine, chosen) };
  }
  /* The mode the home page's box picked for the conversation `id` it started, set before its first message goes: an
     OpenCode conversation's permission mode as its page sets it (ChatPanel setPermissionMode: Edit automatically is
     this window's choice, the rest OpenCode's modes), any other conversation's mode option. It waits a little for the
     conversation to offer its modes. */
  async function homeStartMode(id, mode) {
    const e = manager.get(id);
    const conv = e ? e.conversation : null;
    if (!conv || typeof conv.setOption !== 'function' || typeof conv.options !== 'function') return;
    const modeNow = () => { try { return (conv.options() || []).find((o) => o && o.id === 'mode') || null; } catch (_) { return null; } };
    for (let i = 0; i < 50 && !modeNow(); i++) await new Promise((r) => setTimeout(r, 100));
    const o = modeNow();
    let want = mode;
    if (conv.engine === 'opencode' && /^build(:auto|:bypass)?$/.test(mode)) { autoEdit.set(id, mode === 'build:auto'); want = 'build'; }
    if (!o || !Array.isArray(o.values) || !o.values.some((v) => v && v.value === want) || o.value === want) return;
    await Promise.resolve(conv.setOption('mode', want)).catch((err) => log(`the home page's mode for ${id}: ${(err && err.message) || err}`));
  }
  /* The chat page in the side bar opens its conversations through the same editor. Its page without a conversation has
     the history list too. */
  const sidebar = chatSidebar.createChatSidebar({ vscode, editor, uriOf: (id) => ap.uriOf(id, titleOf(id)), tabOf: (id) => manager.panelOf(id), keys: pageKeys,
    memo: context.workspaceState,
    /* The keys of the home page's message box follow the same settings as a chat page's box. */
    boxKeys: () => ({ ctrlEnter: composerSettings().ctrlEnter, ctrlJ: composerSettings().ctrlJ, behavior: enterBehavior(cfg()) }),
    /* A message from the sidebar's home page is a chat page's first message as well, for the ask for a token mode. */
    start: (o) => { raiseTokenAsk(o && o.text); return codexCmds.startInSidebar({ ...(o || {}), text: (o && o.text) || '' }); }, home: () => codexCmds.home(), ask: (m) => codexCmds.homeAsk(m), log,
    standby: sidebarStandby,
    /* The home page's Sketch editor loads its files from the chat pages' folder, as their pages do. */
    chatUri: context.extensionUri,
    /* The day's Agent Tower tip over the home page's message box, as on a chat page's empty page. */
    towerTip,
    starts: (engine) => homeStartsOf(engine),
    history: { parts: (webview) => historyList.pageParts(vscode, webview, context.extensionUri), attach: (webview, o) => history.attach(webview, { where: () => 'sidebar', always: !!(o && o.always) }) } });
  subs.push(sidebar);
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (['useCtrlEnterToSend', 'ctrlJInsertsNewline', 'codex.composerEnterBehavior'].some((k) => e.affectsConfiguration(`${brand.prefix}.${k}`))) sidebar.boxKeysChanged();
    if (towerTip.affects(e)) sidebar.tipChanged();
  }));
  /* Codex's commands, keys and settings around its panel, and the link over TODO comments (src/host/codex-cmds.js). The
     link of Claude Code or OpenCode shows while its program is there as New Conversation's auto finds it
     (src/host/new-engine.js programHere); null while the engine is not loaded. */
  let codexFoundNow = null;
  const lookProgram = async (engine) => {
    const e = (backend.engines() || []).find((x) => x && x.id === engine);
    return e ? newEnginePick.programHere(e) : null;
  };
  const codexCmds = createCodexCmds({ vscode, log, sidebar, newConversationId, manager, deliver: (id, text, extra) => deliverHere(id, text, extra), toFrontChat,
    /* A word to the page of a conversation just started, once it is ready: the pictures its first message could not
       take (startInSidebar). */
    tellPage: (id, msg) => readyPageOf(id, 15000).then((c) => { if (c) c.post(msg); return !!c; }),
    newEngine: () => newEngine(), codexEngine: () => backend.engine('codex'), conversationOf: (id) => { const e = manager.get(id); return e ? e.conversation : null; },
    startMode: (id, mode) => homeStartMode(id, mode),
    refsOfFiles: (paths) => mentions.refsOfFiles(paths, { folders: folderPaths() }), isChatTab: (t) => ap.isChatTab(t), sessionOfUri: (u) => ap.sessionOfUri(u),
    engineOf: engineOfId, codexFound: () => codexFoundNow, lookProgram, lensReady: renamedSettings, newModel: () => { const f = newOf('codex'); return { model: f.newModel ? `codex/${f.newModel}` : '', effort: f.newEffort, efforts: startKept.read('codex').efforts }; }, findFiles: (q) => files.search(q), ideContext, sound, memo });
  subs.push(codexCmds);
  gate.useView(sidebar.provider);
  const shownIn = (id) => (sidebar.current() === id ? 'sidebar' : 'tab');
  /* A conversation opened here with no page (manager.openUnshown) whose chat tabs all close before one is shown is let
     go of, as closing its last page would. */
  subs.push(vscode.window.tabGroups.onDidChangeTabs((e) => {
    for (const t of (e && e.closed) || []) {
      if (!ap.isChatTab(t)) continue;
      const id = ap.sessionOfUri(t.input.uri);
      if (id && manager.unshown(id) && !chatTabs(id).length && sidebar.current() !== id) manager.letGo(id);
    }
  }));
  /* A conversation's agent as this window knows it, '' before it does. */
  const engineKnown = (id) => { try { return String(backend.engineOf(id) || ''); } catch (_) { return ''; } };
  /* The chat tabs VS Code did not bring back when this window opened (src/host/tab-record.js) open again, a moment after
     the start so that the tabs it did restore are in place; the record of this window's chat tabs is written from then
     on. A window without a folder has no workspace storage and keeps no record. A temporary conversation's tab opens
     again too, whatever its agent: the record follows the tabs, so one in it was still open when the window went, and
     back in its tab it is open as one VS Code restored is, its countdown starting only once that tab is closed
     (docs/temporary-conversations.md, If VS Code is closed). */
  const tabRecord = createTabRecord({
    file: context.storageUri && context.storageUri.scheme === 'file' ? path.join(context.storageUri.fsPath, 'chat-tabs.json') : '',
    tabs: () => vscode.window.tabGroups.all.flatMap((g) => g.tabs.filter((t) => ap.isChatTab(t))
      /* By the conversation's title where this window knows it: from VS Code 1.106 a tab keeps the resource it opened
         with (retitleTab), which names a new conversation New conversation. */
      .map((t) => ({ sessionId: ap.sessionOfUri(t.input.uri), title: titleOf(ap.sessionOfUri(t.input.uri)) || ap.nameOfUri(t.input.uri), viewColumn: g.viewColumn, active: t.isActive,
        engine: engineKnown(ap.sessionOfUri(t.input.uri)) }))),
    shown: (id) => sidebar.current() === id,
    elsewhere: (id) => !!locks.holder(id) && !locks.ownWindow(id),
    /* The tab that was in front of its group opens in front of it again, and its page is made there, as VS Code makes the
       page of a tab it restores in front. One that was behind opens behind, as VS Code restores it: no page until it is
       clicked, named as a restored tab is (restoredName below), with the envelope while its reply is unread; opened in
       front, its page would take its reply for seen and the session list its row for read. */
    reopen: (t, { later = [] } = {}) => {
      if (t.active === true) {
        return Promise.resolve(vscode.commands.executeCommand('vscode.openWith', ap.uriOf(t.sessionId, t.title), ap.VIEW_TYPE,
          { viewColumn: t.viewColumn || vscode.ViewColumn.Active, preview: false, preserveFocus: true }));
      }
      const groups = vscode.window.tabGroups.all || [];
      const group = t.viewColumn > 0 ? groups.find((g) => g.viewColumn === t.viewColumn) : vscode.window.tabGroups.activeTabGroup;
      const tabs = (group && group.tabs) || [];
      const next = tabs.findIndex((x) => ap.isChatTab(x) && later.includes(ap.sessionOfUri(x.input.uri)));
      return Promise.resolve(vscode.commands.executeCommand('_workbench.openWith', ap.uriOfName(t.sessionId, restoredName(t.sessionId, t.title)), ap.VIEW_TYPE,
        [t.viewColumn > 0 ? t.viewColumn - 1 : -1, { inactive: true, preserveFocus: true, pinned: true, index: next >= 0 ? next : tabs.length }]));
    },
    /* A tab VS Code brought back that was closed before the window went (one of a temporary conversation deleted then
       comes back empty) is closed again, every chat tab of that conversation. */
    close: async (ids) => { for (const id of ids) for (const t of chatTabs(id)) await Promise.resolve(vscode.window.tabGroups.close(t, true)); },
    onDidChangeTabs: (fn) => vscode.window.tabGroups.onDidChangeTabs(fn),
    log,
  });
  subs.push(tabRecord);
  /* A chat tab in front that no extension host of this window answers, after the extension host started again while
     the window stayed, is opened again so that this one resolves it (src/host/orphan-tabs.js). Only then: VS Code
     resolves the tabs of a window that reloaded or opened itself, however long a loaded machine takes, and a tab in
     front closed and opened again there would put the tab behind it in front meanwhile. A restart of the extension host
     keeps the window's session id, a reload changes it; where the editor gives none, or always the same one, the tabs
     are looked at as before. */
  const orphanTabs = require('./src/host/orphan-tabs');
  if (orphanTabs.windowStayed(context.workspaceState, SESSION_KEY, vscode.env && vscode.env.sessionId)) {
    subs.push(orphanTabs.createOrphanTabs({ vscode, isChatTab: (t) => ap.isChatTab(t),
      resolved: (uri) => editor.resolved(uri),
      reopen: (uri, viewColumn, focus) => Promise.resolve(vscode.commands.executeCommand('vscode.openWith', uri, ap.VIEW_TYPE,
        { viewColumn: viewColumn || vscode.ViewColumn.Active, preview: false, preserveFocus: !focus })),
      log }));
  }
  /* The chat tabs VS Code restored behind others are named by their conversations' titles (src/host/restored-names.js):
     once the dropped tabs were opened again, and after that when a list teaches a title one of them still waits for.
     The title is the one this window knows, else the one the record of its chat tabs kept. */
  const recordedTabTitle = (id) => { const t = (tabRecord.atStart.find((x) => x.sessionId === id) || {}).title || ''; return t === 'New conversation' ? '' : t; };
  /* The title for a tab restored as the window opens (src/host/restored-front.js titleFor). */
  const restoredTitleOf = (id) => require('./src/host/restored-front').titleFor(titleOf(id), recordedTabTitle(id));
  /* The agent and the title on the block a chat tab shows while it opens (src/ui/opening-splash.js). The agent is the
     one this window knows before the conversation is open, from its list, the conversation host or the record of the
     window's chat tabs, '' when none of them says; the title has no marks, '' for a new conversation. */
  const openingLook = (id) => {
    if (typeof id !== 'string' || !id) return { engine: '', title: '' };
    const engine = engineKnown(id) || hostEngine(id) || (tabRecord.atStart.find((t) => t.sessionId === id) || {}).engine || '';
    return { engine: String(engine), title: plainTitle(restoredTitleOf(id) || '') };
  };
  /* A restored tab of a conversation with a reply nobody here has seen carries the envelope after its title until it
     is clicked, as the Claude Code panel's does; a restored tab of a temporary conversation carries the hourglass
     before its title, and one a scheduled task will send to the alarm clock, as its page draws them. Once its page is
     built, the page names it. */
  const unseenHere = (id) => { try { const s = manager.snapshot(id); return !!(s && s.unseen) || unseenRecord.has(id) || unreadMarks.has(id); } catch (_) { return false; } };
  const restoredName = (id, t) => {
    const n = ap.tabName(t);
    const dressed = n ? dressTitle(id, n) : n;
    return dressed && unseenHere(id) ? marks.withEnvelope(dressed, true, envelope.envelope(vscode)) : dressed;
  };
  const restoredNames = createRestoredNames({ vscode, isChatTab: (t) => ap.isChatTab(t), sessionOf: (u) => ap.sessionOfUri(u), nameOf: (u) => ap.rawNameOfUri(u),
    resolved: (u) => editor.resolved(u), titleOf: (id) => restoredTitleOf(id), tabName: (t, id) => restoredName(id, t),
    uriOf: (id, t) => ap.uriOfName(id, restoredName(id, t)), viewType: ap.VIEW_TYPE, log });
  /* What a restored tab's saved state held for its conversation goes to the page of the tab put in its place: the
     views its page kept (src/ui/views-carry.js), the draft in its box and its Pasted text cards. */
  const carryRestored = (id, state) => {
    if (!state || typeof state !== 'object' || Array.isArray(state)) return;
    /* A tab record kept by a build from before conversations named their engine names none (registry.js
       engineOfRecord); a tab with no record at all has no engine known. */
    const rec = tabRecord.atStart.find((x) => x.sessionId === id);
    const engine = engineKnown(id) || (rec ? engineRegistry.engineOfRecord(rec) : '');
    let views = null;
    try { views = require('./media/view-state.js').own(state, id, engineRegistry.labelOf(engine)); } catch (_) { views = null; }
    if (views && Object.keys(views).length) require('./src/ui/views-carry').hold(id, views);
    const ours = !state.draftOf || state.draftOf === id;
    if (ours && typeof state.draft === 'string' && state.draft.trim() && !drafts.has(id)) drafts.set(id, state.draft);
    const pastes = ours && Array.isArray(state.pastes) ? state.pastes.filter((t) => typeof t === 'string' && t).slice(0, 20) : [];
    if (pastes.length) restoredPastes.set(id, pastes);
  };
  /* The tab VS Code asks this window to resolve as it opens, one in front of its group or one shown before it was
     named, put under its title before its page is made, by the title the window knows or the record kept. */
  const restoredFront = require('./src/host/restored-front').createRestoredFront({ vscode, isChatTab: (t) => ap.isChatTab(t), sessionOf: (u) => ap.sessionOfUri(u),
    nameOf: (u) => ap.nameOfUri(u), titleOf: (id) => restoredTitleOf(id), tabName: (t) => ap.tabName(t), uriOf: (id, t) => ap.uriOf(id, t),
    carry: carryRestored, focusGroup: (column) => (GROUP_FOCUS[column - 1] ? vscode.commands.executeCommand(GROUP_FOCUS[column - 1]) : undefined), viewType: ap.VIEW_TYPE, log });
  if (tabRecord.atStart.length) log(`the record of this window's chat tabs has ${tabRecord.atStart.length}, ${tabRecord.atStart.filter((t) => recordedTabTitle(t.sessionId)).length} with a title`);
  let namesStarted = false;
  let namesSoon = null;
  const nameRestoredSoon = () => {
    if (!namesStarted || namesSoon || !restoredNames.pending()) return;
    namesSoon = setTimeout(() => { namesSoon = null; restoredNames.run().catch(() => {}); }, 300);
  };
  subs.push({ dispose: () => clearTimeout(namesSoon) });
  titlesLearned = nameRestoredSoon;
  /* A tab restored behind others gets or loses the hourglass as its conversation's temporary state changes, which Agent
     Tower may report only once this window has started. */
  subs.push(temporaries.onDidChange(() => nameRestoredSoon()));
  subs.push(alarms.onDidChange(() => nameRestoredSoon()));
  const nameRestored = () => { namesStarted = true; return restoredNames.run().catch((e) => log(`naming the restored chat tabs failed: ${(e && e.message) || e}`)); };
  /* Settles once the dropped tabs were opened again, or were not to be, and the restored ones named, for the window
     tests (startTabs below). */
  let droppedReopened = null;
  const reopenedAtStart = new Promise((r) => { droppedReopened = r; });
  /* The conversations whose dropped tabs were opened again, for the window tests (droppedTabs below). */
  let droppedOpened = [];
  const recordTimer = setTimeout(() => {
    if (vscode.workspace.isTrusted === false) { nameRestored().finally(droppedReopened); return; }
    tabRecord.restore({ reopen: vscode.workspace.getConfiguration(brand.prefix).get('reopenDroppedTabs') !== false }).then((opened) => {
      droppedOpened = opened.slice();
      /* The words name the tabs by their agent, as the record has it for each (src/host/tab-record.js). */
      const engines = opened.map((id) => (tabRecord.atStart.find((t) => t.sessionId === id) || {}).engine || engineKnown(id));
      if (opened.length && typeof vscode.window.setStatusBarMessage === 'function') vscode.window.setStatusBarMessage(droppedNote(opened.length, engines), 10000);
    }).catch((e) => log(`opening the dropped chat tabs failed: ${(e && e.message) || e}`)).then(nameRestored).finally(droppedReopened);
  }, 1000);
  subs.push({ dispose: () => clearTimeout(recordTimer) });
  /* The messages a window that closed kept for a conversation (src/host/unsent.js) go a moment after the start, once the
     tab in front has taken its own, without the tabs being shown: a conversation a chat tab of this window holds opens
     here with no page (manager.openUnshown) and is sent them. In the conversation host it goes on there; in the window
     it runs here until its tab is shown or closed, or the window closes. Taking the record sends each message once. */
  async function sendUnsentOfTabs() {
    const ids = [...new Set(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => ap.isChatTab(t)).map((t) => ap.sessionOfUri(t.input.uri)))]
      .filter((id) => id && !manager.has(id) && unsent.has(id));
    for (const id of ids) {
      const r = await openUnshown(id);
      if (!r.ok) { log(`${id} did not open for the messages a closed window kept: ${r.error || 'another window has it'}`); continue; }
      const left = unsent.take(id);
      if (left.length) resendUnsent(id, left);
      else manager.letGo(id);
    }
    return ids.length;
  }
  /* Opens `id` here with no page (manager.openUnshown). In the window its events from then on are kept for the page
     that takes it up (refresh above), up to UNSHOWN_KEEP_MAX of them. */
  async function openUnshown(id) {
    const r = await manager.openUnshown(id);
    const conv = r.ok && manager.unshown(id) ? r.entry.conversation : null;
    if (conv && !backend.usesHost && typeof conv.takeLate !== 'function') require('./src/host/late-events').keepLate(conv, { ms: UNSHOWN_KEEP_MS, max: UNSHOWN_KEEP_MAX });
    return r;
  }
  /* Settles once those messages went, for the window tests (startTabs below). */
  let unsentSent = null;
  const unsentAtStart = new Promise((r) => { unsentSent = r; });
  const unsentTimer = setTimeout(() => {
    sendUnsentOfTabs().catch((e) => log(`sending the messages closed windows kept failed: ${(e && e.message) || e}`)).finally(unsentSent);
  }, UNSENT_AFTER_MS);
  subs.push({ dispose: () => clearTimeout(unsentTimer) });
  /* Closes the conversation's chat tabs, and the sidebar's when it shows the conversation. */
  const closeShown = async (id) => {
    const tabs = chatTabs(id);
    /* `true` keeps the focus where the user has it, for example in a supervisor's message box. */
    const closed = tabs.length ? (await vscode.window.tabGroups.close(tabs, true)) !== false : true;
    if (sidebar.current() === id) sidebar.close();
    return closed;
  };

  /* Deleting a session also removes its plan files and scratch folder, since Agent Tower only reads the plans folder and
     nothing else clears them. */
  /* With keepScratch the scratch folder stays, for Agent Tower to remove (docs/protocol.md, Actions). */
  const removeConversation = (id, { keepScratch = false } = {}) => backend.deleteSession(id).then(() => {
    const gone = workplan.removePlan(id);
    if (gone.length) log(`deleted the plan files of ${id}: ${gone.join(', ')}`);
    unwatched.forget(id);
    interrupted.forget(id);
    unsent.forget(id);
    viewRecord.drop(id);
    bookmarkStore.drop(id);
    try {
      if (!keepScratch && workplan.removeScratch(id)) log(`deleted the scratch folder of ${id}`);
    } catch (e) { log(`could not delete the scratch folder of ${id}: ${e.message}`); }
    nudge();
  });
  /* What this window keeps in memory for a temporary conversation it has deleted, of any engine. */
  const forgetDeleted = (id) => { drafts.delete(id); draftRecord.set(id, ''); made.delete(id); titles.delete(id); folders.delete(id); autoEdit.set(id, false); unwatched.forget(id); viewRecord.drop(id); bookmarkStore.drop(id); nudge(); };
  /* The conversations a reply can link to are read again when an open conversation or OpenCode's list changes. */
  const listChanged = new vscode.EventEmitter();
  let soon = null;
  const nudge = () => { if (!soon) soon = setTimeout(() => { soon = null; listChanged.fire(); }, 200); };
  subs.push(listChanged, { dispose: () => clearTimeout(soon) }, manager.onDidChange(nudge), backend.onDidChangeSessions(nudge));
  subs.push(listChanged.event(() => links.refresh()));
  /* An empty page left open lists the conversations made since it opened (chat-panel.js recentChanged). */
  subs.push(listChanged.event(() => { for (const c of chats) if (typeof c.recentChanged === 'function') c.recentChanged(); }));
  /* Renames the conversation in OpenCode, and in this window at once when it is open here. */
  const renameConversation = async (id, title) => {
    const plain = plainTitle(title);
    if (!plain) throw new Error('the title has nothing but marks in it');
    await backend.renameSession(id, plain);
    if (manager.get(id)) manager.update([{ id, title: plain }]);
  };

  /* A command that started a conversation in a new tab sets agentTower.chat.preferredLocation to panel, as the Claude
     Code panel's Open in New Tab does; resolves with `made`. */
  const inNewTab = (made) => { if (made) preferredLocation.set('panel'); return made; };
  /* The chat tab, the one in front first, then the newest, of a conversation that has had no message or reply yet and
     whose agent is the one New Conversation starts: Open on a chat tab's own title bar goes back to it rather than
     starting another, as the Claude Code panel's Open goes back to a tab not used yet. */
  const unusedChat = () => {
    const engine = newEngine();
    const front = frontChat();
    return [...(front ? [front] : []), ...[...chats].reverse()].find((c) => c.conversation && !sidebar.isSidebar(c.panel)
      && c.conversation.engine === engine && nothingToFork(c.conversation.id)) || null;
  };
  subs.push(
    vscode.commands.registerCommand(`${brand.prefix}.newConversation`, () => newConversation().then(inNewTab)),
    /* The editor title bar's button, as the Claude Code panel's Open: the chat sidebar while
       agentTower.chat.preferredLocation says so. Else, from a chat tab's own title bar (`arg` its resource), a
       conversation that has had no message, else a new one; from anywhere else, the chat tab used last, else a chat tab
       restored and not loaded yet, else a new conversation. */
    vscode.commands.registerCommand(`${brand.prefix}.openLastConversation`, async (arg) => {
      if (preferredLocation.get() === 'sidebar') return vscode.commands.executeCommand(`${brand.prefix}.openSidebar`);
      if (arg instanceof vscode.Uri && ap.sessionOfUri(arg)) {
        await lookAuto();
        const idle = unusedChat();
        if (idle) { idle.panel.reveal(idle.panel.viewColumn, false); return true; }
        return newConversation();
      }
      const chat = usedChat();
      if (chat) { chat.panel.reveal(chat.panel.viewColumn, false); return true; }
      const tab = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((t) => ap.isChatTab(t));
      if (tab) { await vscode.commands.executeCommand('vscode.openWith', tab.input.uri, ap.VIEW_TYPE, { preview: false, viewColumn: tab.group.viewColumn }); return true; }
      return newConversation();
    }),
    /* The hourglass button after Open in the editor title bar: a temporary conversation started where Open starts a new
       one, in the chat sidebar while agentTower.chat.tabBarButton or agentTower.chat.preferredLocation says sidebar and
       else in a new tab, with the agent New Conversation starts (temporaryEngine). */
    vscode.commands.registerCommand(`${brand.prefix}.openTemporaryConversation`, async () => {
      await lookAuto();
      const engine = await temporaryEngine(newEngine());
      if (!engine) { tell('None of the agents in this window can start temporary conversations.'); return false; }
      const inSidebar = vscode.workspace.getConfiguration(brand.prefix).get('tabBarButton') === 'sidebar' || preferredLocation.get() === 'sidebar';
      return newConversationId({ engine, where: inSidebar ? 'sidebar' : 'tab', waits: true, user: true, asTemporary: true }).then((id) => !!id);
    }),
    vscode.commands.registerCommand(`${brand.prefix}.newOpenCodeConversation`, () => newConversationId({ engine: 'opencode', user: true }).then((id) => inNewTab(!!id))),
    vscode.commands.registerCommand(`${brand.prefix}.newClaudeConversation`, () => newConversationId({ engine: 'claude', user: true }).then((id) => inNewTab(!!id))),
    vscode.commands.registerCommand(`${brand.prefix}.newCodexConversation`, () => newConversationId({ engine: 'codex', waits: true, user: true }).then((id) => inNewTab(!!id))),
    vscode.commands.registerCommand(`${brand.prefix}.newAntigravityConversation`, () => newConversationId({ engine: 'antigravity', user: true }).then((id) => inNewTab(!!id))),
    /* On the sidebar's own page for a new conversation it keeps that page (newConversationId `keepsOwn`), as do the +
       below, Ctrl+N there and the session list's New in sidebar. */
    vscode.commands.registerCommand(`${brand.prefix}.newConversationInSidebar`, () => newConversationId({ where: 'sidebar', waits: true, user: true, keepsOwn: true }).then((id) => !!id)),
    /* The + in the chat sidebar's title bar, named New Session there as on the Claude Code panel's: New Conversation in
       the Sidebar. */
    vscode.commands.registerCommand(`${brand.prefix}.sidebarNewSession`, () => vscode.commands.executeCommand(`${brand.prefix}.newConversationInSidebar`)),
    vscode.commands.registerCommand(`${brand.prefix}.newConversationInNewWindow`, () => newConversationId({ where: 'window', waits: true, user: true }).then((id) => !!id)),
    vscode.commands.registerCommand(`${brand.prefix}.newConversationInPrimaryEditor`, () => newConversationId({ where: 'primary', waits: true, user: true }).then((id) => !!id)),
    /* Ctrl+N (Cmd+N on macOS) where a chat page has focus, as Claude Code's and Codex's own panels have it: a new
       conversation with the agent of the one shown, in a new tab from a tab and in the sidebar from the sidebar. An empty
       sidebar starts the agent New Conversation would. Ctrl+Shift+Esc (`setsPreferredLocation`) is the Claude Code
       panel's Open in New Tab key, and sets agentTower.chat.preferredLocation as that does. */
    vscode.commands.registerCommand(`${brand.prefix}.newConversationFromPage`, (arg) => {
      const where = arg && arg.where === 'sidebar' ? 'sidebar' : 'tab';
      const tab = activeTab();
      const id = where === 'sidebar' ? sidebar.current() : (ap.isChatTab(tab) ? ap.sessionOfUri(tab.input.uri) : '');
      const ok = newConversationId({ engine: id ? engineOfId(id) : '', where, waits: true, user: true, keepsOwn: where === 'sidebar' }).then((made) => !!made);
      return where === 'tab' && arg && arg.setsPreferredLocation === true ? ok.then(inNewTab) : ok;
    }),
    vscode.commands.registerCommand(`${brand.prefix}.closeSidebarConversation`, () => sidebar.close()),
    /* The sidebar's history button: shows the view with its history list open, at the top of its page. Without the
       session list's rows, Open Conversation, which opens the one picked in the sidebar. */
    /* The walkthrough of the chat pages (package.json walkthroughs), as Claude Code's Open Walkthrough: beside the chat
       tabs' locked group, both groups on the screen (src/host/walkthrough.js). */
    vscode.commands.registerCommand(`${brand.prefix}.openWalkthrough`, () => openWalkthrough(vscode,
      `${context.extension ? context.extension.id : 'xnervwang.agent-tower'}#agentTower.chatWalkthrough`)),
    /* The sidebar's history button: a second press closes the list, as Claude Code's Hide does. */
    vscode.commands.registerCommand(`${brand.prefix}.showHistory`, async () => {
      await sidebar.show();
      const webview = await sidebar.whenBuilt();
      if (webview && history.available()) return history.show(webview, { at: 'top', toggle: true });
      log(webview ? 'history list: the session list gave no rows, so Open Conversation lists the conversations' : 'history list: the sidebar view was not built in time');
      return pickConversation('sidebar');
    }),
    /* In the sidebar's title bar while its list is open, in place of the history button: the list closes, as Claude
       Code's Hide Session History closes it. */
    vscode.commands.registerCommand(`${brand.prefix}.hideHistory`, () => {
      const webview = sidebar.webview();
      if (!webview || !sidebar.historyOpen()) return false;
      return history.show(webview, { at: 'top', toggle: true });
    }),
    /* The editor title bar's button with agentTower.chat.tabBarButton set to sidebar: the view, with what it holds. As
       the Claude Code panel's Open in Side Bar, it sets agentTower.chat.preferredLocation to sidebar. */
    vscode.commands.registerCommand(`${brand.prefix}.openSidebar`, () => {
      preferredLocation.set('sidebar');
      return vscode.commands.executeCommand(`${sidebar.viewId}.focus`);
    }),
    /* `arg` is the conversation's id, or { id, fromList } from the Conversations list's Open in Agent Tower Chat. */
    vscode.commands.registerCommand(`${brand.prefix}.openConversation`, (arg) => {
      const id = typeof arg === 'string' ? arg : arg && arg.id;
      /* Run with an argument that names no conversation, it answers at once; the pick is the Command Palette's. */
      if (arg !== undefined && !id) return false;
      return id ? openSession(id, 'tab', { fromList: !!(arg && arg.fromList === true) }) : pickConversation();
    }),
    /* From a chat tab's editor title bar and its tab's context menu, and from a page's /rename. `given`: a title to
       rename it with, without asking; a menu's second argument, which is not a string, is ignored. */
    vscode.commands.registerCommand(`${brand.prefix}.renameConversation`, async (arg, given) => {
      const id = conversationOf(arg);
      if (!id) return false;
      if (!backend.canRename(id)) { tell(`${engineLabel(id)} cannot rename this conversation from here.`); return false; }
      if (unnamable(id)) { tell('A temporary Codex conversation cannot be renamed: Codex keeps no record of it to hold the name. Keep it first.'); return false; }
      const s = manager.snapshot(id);
      /* A Codex conversation's box asks in words of its own, the others' as Claude Code's Rename Session Tab; the title
         it starts with is selected whole. */
      const codexBox = backend.engineOf(id) === 'codex';
      const prompt = codexBox ? 'A new title for this Codex conversation' : 'Rename session tab';
      const empty = codexBox ? 'Enter a title.' : 'Enter a session name';
      const title = typeof given === 'string' && plainTitle(given).trim() ? given
        : await vscode.window.showInputBox({ prompt, value: plainTitle((s && s.named && s.title) || titleOf(id)),
          validateInput: (v) => (plainTitle(v).trim() ? null : empty) });
      if (title === undefined || !plainTitle(title).trim()) return false;
      /* The sidebar's Codex conversation that waits has no thread to hold a name: the name is kept for the one its first
         message starts. */
      if (standsByHere(id)) { nameStandby(id, cleanTitle(title)); return true; }
      /* Codex refusing says why, in words of its own. */
      try { await titleRecords.rename(id, cleanTitle(title), { by: 'user' }, renameConversation); } catch (e) {
        fail(backend.engineOf(id) === 'codex' ? 'Codex could not rename it' : "Couldn't rename the conversation", e); return false;
      }
      return true;
    }),
    vscode.commands.registerCommand(`${brand.prefix}.forkConversation`, async (arg) => {
      const id = conversationOf(arg);
      if (!id) return false;
      const f = await forkWhole(id);
      return !!f && f.opened;
    }),
    /* From a chat tab's context menu, which passes that tab (and the selected tabs), and the chat page's, which acts on
       the tab in front: the tab and the conversation's row in the session list show it unread until the user looks at
       it again. */
    /* The page's right-click menu on a link or on words selected in a reply: `ctx` is the page's data-vscode-context
       (chat.js menuContext), naming the conversation and what the menu was opened on. */
    vscode.commands.registerCommand(`${brand.prefix}.copyLink`, async (ctx) => {
      const link = ctx && typeof ctx.link === 'string' ? ctx.link : '';
      if (!link) return false;
      await vscode.env.clipboard.writeText(link);
      return true;
    }),
    vscode.commands.registerCommand(`${brand.prefix}.openLinkInBrowser`, async (ctx) => {
      const link = ctx && typeof ctx.link === 'string' && /^https?:\/\//i.test(ctx.link) ? ctx.link : '';
      if (!link) return false;
      /* VS Code's integrated browser where it has one, else the Simple Browser, else the system's. */
      for (const [cmd, ...args] of [['workbench.action.browser.open', link], ['simpleBrowser.show', link]]) {
        try { await vscode.commands.executeCommand(cmd, ...args); return true; } catch (_) { /* not in this VS Code */ }
      }
      return vscode.env.openExternal(vscode.Uri.parse(link));
    }),
    vscode.commands.registerCommand(`${brand.prefix}.revealLink`, async (ctx) => {
      const page = menuPage(ctx);
      if (!page || typeof ctx.path !== 'string' || !ctx.path) return false;
      try { return await page.revealFile(ctx.path); } catch (e) { tell(e.message); return false; }
    }),
    vscode.commands.registerCommand(`${brand.prefix}.quoteSelection`, (ctx) => {
      const page = menuPage(ctx);
      if (!page || typeof ctx.text !== 'string') return false;
      page.quote(ctx.text);
      return true;
    }),
    /* Archive Closed Rows on the plan bar's menu, for the conversation the page shows (chat/src/host/plan-bar.js). */
    vscode.commands.registerCommand(`${brand.prefix}.archiveClosedRows`, (ctx) => {
      const id = ctx && typeof ctx.agentTowerChatSession === 'string' ? ctx.agentTowerChatSession : '';
      return id ? planBar.archive(id) : false;
    }),
    vscode.commands.registerCommand(`${brand.prefix}.askAboutSelection`, (ctx) => {
      const page = menuPage(ctx);
      if (!page || typeof ctx.text !== 'string') return false;
      page.askAbout(ctx.text);
      return true;
    }),
    /* Add to Group from the page's own menu or the Command Palette: the conversation goes into a group of the
       Conversations list (src/host.js addToGroup). */
    vscode.commands.registerCommand(`${brand.prefix}.addToGroup`, async (arg) => {
      const id = arg && typeof arg.agentTowerChatSession === 'string' && arg.agentTowerChatSession ? arg.agentTowerChatSession : conversationOf(arg);
      if (!id || !core || typeof core.addToGroup !== 'function') return false;
      const source = agentSourceOf(engineOfId(id));
      const r = await core.addToGroup(source, id);
      if (r === 'gone') tell('This conversation is not in the Conversations list.');
      else if (r === 'archived') tell('This conversation is archived. Unarchive it to add it to a group.');
      else if (r === 'refused') tell('Groups change only in a trusted workspace.');
      return r === 'done';
    }),
    /* The Claude Code and OpenCode pages' own menu names these three as the Claude Code panel's menu does (Mark Session
       as Unread, Rename Session Tab, Add Session Tab to Group, package.json webview/context); each does what its
       command of the conversation does. */
    ...[['markSessionUnread', 'markUnread'], ['renameSessionTab', 'renameConversation'], ['addSessionTabToGroup', 'addToGroup']].map(([as, to]) =>
      vscode.commands.registerCommand(`${brand.prefix}.${as}`, (...args) => vscode.commands.executeCommand(`${brand.prefix}.${to}`, ...args))),
    vscode.commands.registerCommand(`${brand.prefix}.markUnread`, async (arg, selected) => {
      const ids = unreading.chosen(arg, selected, conversationOf);
      if (!ids.length) return false;
      for (const id of ids) unreadMarks.mark(id);
      if (core && typeof core.markUnread === 'function') {
        const bySource = new Map();
        for (const id of ids) {
          const source = agentSourceOf(engineOfId(id));
          bySource.set(source, [...(bySource.get(source) || []), id]);
        }
        for (const [source, list] of bySource) {
          try { await core.markUnread(source, list); } catch (e) { log(`marking ${list.join(', ')} unread in the session list failed: ${(e && e.message) || e}`); }
        }
      }
      return true;
    }),
    /* Archive, as the conversation list's button does (src/host/archive-here.js): the tab stays open, and a turn that
       runs goes on, a wake-up of a Codex conversation too, as for every agent's conversation. */
    vscode.commands.registerCommand(`${brand.prefix}.archiveConversation`, async (arg) => {
      const id = conversationOf(arg);
      const engine = id ? backend.engineOf(id) : '';
      const agent = engineAgents.AGENTS.find((a) => a.engine === engine);
      const r = await archiving.archiveHere(core, agent ? agent.id : ap.ID, id);
      if (r.outcome === 'archived') log(`archived ${id}`);
      const words = archiving.archiveWords(r, id ? titleOf(id) : '');
      if (words.error) fail("Couldn't archive the conversation", new Error(r.reason)); else tell(words.text);
      return r.outcome === 'archived';
    }),
    /* Pause, Resume and Clear Goal: the Codex conversation named, or the one of the chat tab in front
       (engine-source.js changeGoal). Codex refusing says why in its own words. */
    ...['pause', 'resume', 'clear'].map((act) => vscode.commands.registerCommand(`${brand.prefix}.${act}Goal`, async (arg) => {
      const r = await engineAgents.changeGoal(backend, conversationOf(arg), act);
      if (r.outcome === 'failed') fail(`Codex could not ${act} the goal`, new Error(r.reason));
      else if (r.outcome !== 'done') tell(r.reason);
      return r.outcome === 'done';
    })),
    /* Set Goal: an objective for the Codex conversation named, or the one of the chat tab in front, which Codex then
       works toward on its own (src/host/goal-set.js). Given no words, it asks for them with the objective the goal has
       now filled in. */
    vscode.commands.registerCommand(`${brand.prefix}.setGoal`, async (arg, objective) => {
      const id = conversationOf(arg);
      let text = typeof objective === 'string' ? objective.trim() : '';
      if (!text) {
        const ready = goals.goalEngine(backend, id);
        if (!ready.engine) { tell(ready.reason); return false; }
        const typed = await vscode.window.showInputBox({ prompt: goals.GOAL_PROMPT, placeHolder: goals.GOAL_EXAMPLE, value: await goals.objectiveOf(ready.engine, id),
          validateInput: (v) => (String(v || '').trim() ? null : 'Enter the goal.') });
        if (typeof typed !== 'string' || !typed.trim()) return false;
        text = typed.trim();
      }
      const r = await goals.setGoalHere(backend, id, text);
      if (r.outcome === 'failed') fail('Codex could not set the goal', new Error(r.reason));
      else if (r.outcome !== 'done') tell(r.reason);
      return r.outcome === 'done';
    }),
    vscode.commands.registerCommand(`${brand.prefix}.showMcpServers`, () => showMcp()),
    vscode.commands.registerCommand(`${brand.prefix}.showLogs`, () => { showHostLog(); channel.show(true); return true; }),
    /* Show Typing Delay: the figures of the keys typed lately into the message box of the chat page meant (pageMeant),
       which the page keeps (media/key-times.js); with no chat page open, says so. Resolves to what it showed, { text,
       figures }, for the window test. */
    vscode.commands.registerCommand(`${brand.prefix}.showTypingDelay`, async (arg) => {
      const typing = require('./src/host/typing-delay');
      const c = pageMeant(arg);
      if (!c || c.disposed) {
        const text = 'No chat page is open. Open a conversation, type in its message box, and run Show Typing Delay again.';
        tell(text);
        return { text, figures: null };
      }
      const id = c.conversation && typeof c.conversation.id === 'string' ? c.conversation.id : '';
      const figures = await c.keyTimes(3000);
      const text = typing.words(figures, { title: id ? titleOf(id) : '' });
      tell(text);
      return { text, figures };
    }),
    /* Move Conversations from Claude Code's Panel and Codex's Page: the start's offer, asked now (src/host/official-tabs.js). */
    vscode.commands.registerCommand(`${brand.prefix}.moveOfficialTabs`, () => offerOfficialTabs(true)),
    vscode.commands.registerCommand(`${brand.prefix}.stopBackgroundConversations`, () => background.stopBackground({
      confirm: background.confirmer(vscode, background.STOP, (text) => { told.push(String(text)); if (told.length > 50) told.shift(); }),
      tell, log, askHost: (method, params) => require('../src/agent-host/remote').askHost(method, { log, params }),
      markStopped: () => require('../src/agent-host/remote').markStopped(), unmark: () => require('../src/agent-host/remote').unmarkStopped(),
    })),
    vscode.commands.registerCommand(`${brand.prefix}.restartBackgroundHost`, () => background.restartBackground({
      confirm: background.confirmer(vscode, background.RESTART, (text) => { told.push(String(text)); if (told.length > 50) told.shift(); }),
      tell, log, askHost: (method, params) => require('../src/agent-host/remote').askHost(method, { log, params }),
      /* With none running, as after Stop Background Conversations, a host is started as opening a conversation starts
         one: an engine's view of the host connects, which lets the user's stop go (src/agent-host/remote.js connect). */
      start: backend && backend.usesHost ? () => {
        const e = backend.engines().map((x) => backend.engine(x.id)).find((x) => x && typeof x.connect === 'function');
        return e ? e.connect() : false;
      } : null,
    })),
    /* Go to Next and Previous Prompt (Ctrl+Alt+Down and Up, Cmd+Alt on macOS), as the Claude Code panel's: the page goes
       to your next or previous message, as its rail's arrows do. */
    vscode.commands.registerCommand(`${brand.prefix}.nextPrompt`, (arg) => { const c = pageMeant(arg); if (c) c.pageKey({ type: 'step', dir: 1 }); return !!c; }),
    vscode.commands.registerCommand(`${brand.prefix}.previousPrompt`, (arg) => { const c = pageMeant(arg); if (c) c.pageKey({ type: 'step', dir: -1 }); return !!c; }),
    /* Ctrl+F in a chat tab with the keyboard outside its page, as on the tab's title (package.json keybindings): the
       page's Find in session bar opens in place of VS Code's find box, as on the Claude Code panel. */
    vscode.commands.registerCommand(`${brand.prefix}.findInConversation`, (arg) => { const c = pageMeant(arg); if (c) c.pageKey({ type: 'find' }); return !!c; }),
    /* Focus Last Message, as the Claude Code panel's: the keyboard's focus on the conversation's last message. */
    vscode.commands.registerCommand(`${brand.prefix}.focusLastMessage`, (arg) => {
      const c = pageMeant(arg);
      if (!c) { tell('No open conversation to focus.'); return false; }
      c.panel.reveal(c.panel.viewColumn, false);
      c.pageKey({ type: 'focusLast' });
      return true;
    }),
    /* Toggle Focus View (Ctrl+Alt+F) turns it on or off in the conversation of the page meant, and in no other; the
       answer is whether it is on there now, undefined with no conversation to turn it in. */
    vscode.commands.registerCommand(`${brand.prefix}.toggleFocusView`, (arg) => {
      const c = pageMeant(arg);
      const id = c && c.conversation && typeof c.conversation.id === 'string' ? c.conversation.id : '';
      if (!id || !view.setFocus(!view.focus(id), id)) return undefined;
      return view.focus(id);
    }),
    vscode.commands.registerCommand(`${brand.prefix}.connectProvider`, () => connectProvider()),
    vscode.commands.registerCommand(`${brand.prefix}.signIn`, (engineId, channelName, how) => signIn(engineId, channelName, how)),
    /* Install an Agent: with no agent named, a pick of the four, each saying whether it is installed; one named, its
       dialog (src/host/agent-install.js). `how` { from: 'page' } is a chat page's Install under a turn that could not
       start the program: the page stays, no new conversation opens after, and the answer is whether the program is
       found now, by which the page sends that turn's message again (src/ui/chat-panel.js installAndResend). */
    vscode.commands.registerCommand(INSTALL_AGENT, async (engine, how) => {
      const id = typeof engine === 'string' ? engine.trim() : '';
      if (!id) return installs.choose();
      if (!newEnginePick.ORDER.includes(id)) { warn(`There is no agent named ${id} to install here.`); return false; }
      if (!(how && typeof how === 'object' && how.from === 'page')) return installs.offer(id, {});
      return (await installs.offer(id, { then: () => {} })) === true && installs.known(id) === 'found';
    }),
    /* From the Command Palette with no argument; a Claude Code page's /terminal names its folder and channel. */
    vscode.commands.registerCommand(`${brand.prefix}.openClaudeInTerminal`, (arg) => claudeTerminal.open(arg && typeof arg === 'object' && !Array.isArray(arg)
      ? { cwd: typeof arg.cwd === 'string' ? arg.cwd : '', channel: typeof arg.channel === 'string' ? arg.channel : '', location: arg.location === 'bottom' ? 'bottom' : '' } : {})),
    /* From the Command Palette with no argument; an OpenCode page's /terminal names its folder, a Codex page's its
       folder, its channel and the panel. */
    vscode.commands.registerCommand(OPENCODE_TERMINAL, (arg) => openCodeTerminal.open(terminalArg(arg))),
    vscode.commands.registerCommand(CODEX_TERMINAL, (arg) => codexTerminal.open(terminalArg(arg))),
    /* Cmd+Esc from an editor (`from` 'editor') takes the lines selected there along as an @ reference, as Claude Code's
       panel does; from the welcome page, an empty editor group, a list, a text box or the terminal it only moves the
       focus (package.json keybindings), opening a conversation when no chat tab is open. */
    vscode.commands.registerCommand(`${brand.prefix}.focusInput`, (from) => {
      const ed = from === 'editor' ? vscode.window.activeTextEditor : null;
      const ref = ed && ed.document && ed.document.uri.scheme === 'file' && ed.selection && !ed.selection.isEmpty ? refOf(ed.document.uri.fsPath, ed) : null;
      /* The page in front, the empty sidebar's page for a new conversation included, which may already have a draft. */
      return toFrontChat((c) => { if (ref) c.compose({ refs: [ref] }); c.focusInput(); }, frontChat);
    }),
    /* Back from the chat tab to the file editor last in front. */
    /* src/host/blur-target.js: a file editor or tab, else the first editor group, as Claude Code's panel goes there. */
    /* `arg` { otherChat: true }: pressed where none of the other Cmd+Esc keys is meant while Claude Code's panel shows a
       chat (package.json). With none of the extension's pages holding the keyboard it came from that panel, which VS
       Code sets no context key for: the panel is the chat used last, so that Cmd+Esc in the editor goes back to it
       through Claude Code's own key. The way to the editor is this one all the same: the panel's own goes to the first
       editor group, which may hold a chat tab, whose page would then take the keyboard and be the chat used last. */
    vscode.commands.registerCommand(`${brand.prefix}.blurInput`, async (arg) => {
      if (arg && arg.otherChat === true && !pageKeys.holder()) otherChatLast(true);
      const to = blurTarget({ last: selection.lastEditor(), visible: vscode.window.visibleTextEditors,
        groups: (vscode.window.tabGroups && vscode.window.tabGroups.all) || [],
        isFileTab: (t) => t.input instanceof vscode.TabInputText && t.input.uri.scheme === 'file' });
      if (to && to.editor) await vscode.window.showTextDocument(to.editor.document, { viewColumn: to.editor.viewColumn, preserveFocus: false });
      else if (to) await vscode.window.showTextDocument(to.uri, { viewColumn: to.viewColumn, preserveFocus: false });
      else await vscode.commands.executeCommand('workbench.action.focusFirstEditorGroup');
      return true;
    }),
    /* A notebook cell's editor names its notebook, with the cell and the lines selected in it before the reference, and
       a file's version that Source Control opens names the file, as Claude Code's command does. */
    vscode.commands.registerCommand(`${brand.prefix}.insertAtMention`, () => {
      const ed = vscode.window.activeTextEditor;
      const uri = ed && ed.document && ed.document.uri;
      if (uri && uri.scheme === 'vscode-notebook-cell') {
        const cell = (vscode.workspace.notebookDocuments || []).flatMap((d) => d.getCells()).find((c) => c.document === ed.document);
        if (!cell || cell.notebook.uri.scheme !== 'file') { tell('Open a file in the editor first.'); return false; }
        const ref = mentions.refFor(cell.notebook.uri.fsPath, { folders: folderPaths() });
        if (!ref) return false;
        const words = ed.selection && !ed.selection.isEmpty ? mentions.cellWords(cell.index, mentions.linesOf(ed.selection), ed.document.lineCount) : '';
        return toFrontChat((c) => c.compose(words ? { refs: [ref], draft: `${words} ${ref.token}` } : { refs: [ref] }));
      }
      if (uri && uri.scheme === 'git' && uri.fsPath) {
        const ref = mentions.refFor(uri.fsPath, { folders: folderPaths(), ...(ed.selection && !ed.selection.isEmpty ? mentions.linesOf(ed.selection) : {}) });
        return ref ? toFrontChat((c) => c.compose({ refs: [ref] })) : false;
      }
      if (!uri || uri.scheme !== 'file') { tell('Open a file in the editor first.'); return false; }
      const ref = refOf(uri.fsPath, ed);
      return ref ? toFrontChat((c) => c.compose({ refs: [ref] })) : false;
    }),
    /* Add to Codex Chat, the editor's right-click menu while the chat page the editor's commands add to is a Codex
       conversation's: the lines selected, or the cursor's line, as Codex's own command adds them. */
    vscode.commands.registerCommand(`${brand.prefix}.addToCodexChat`, () => {
      const ed = vscode.window.activeTextEditor;
      const uri = ed && ed.document && ed.document.uri;
      if (!uri || uri.scheme !== 'file') { tell('Open a file in the editor first.'); return false; }
      const ref = mentions.refFor(uri.fsPath, { folders: folderPaths(), ...codexLines(ed.selection) });
      return ref ? toFrontChat((c) => c.compose({ refs: [ref] })) : false;
    }),
    /* Called from the Explorer's context menu with the files selected there, or the Source Control view's, or from the
       Command Palette with the editor's file and selection. */
    vscode.commands.registerCommand(`${brand.prefix}.addToConversation`, (...args) => {
      const ed = vscode.window.activeTextEditor;
      /* The Explorer's files and folders, the Source Control view's changed files (src/host/editor-entries.js), or the
         editor's file. */
      const given = urisOf(args, (u) => u instanceof vscode.Uri);
      const list = given.length ? given : ed ? [ed.document.uri] : [];
      const paths = list.filter((u) => u && u.scheme === 'file').map((u) => u.fsPath);
      const { refs, note } = mentions.refsOfFiles(paths, { folders: folderPaths(), linesIn: (file) => selectedIn(file, ed) });
      if (!refs.length) { tell(note); return false; }
      return toFrontChat((c) => c.compose({ refs }));
    }),
    /* Fix with Agent Tower among the quick fixes: "Fix this problem in" the place's lines, and the problems as a card
       (src/host/editor-attachments.js), as Claude Code's Fix with Claude Code. A file with edits not saved is saved
       first when agentTower.chat.autosave is on, and else the card says its lines on disk may differ. */
    vscode.commands.registerCommand(FIX_COMMAND, (uri, diagnostics) => {
      if (!(uri instanceof vscode.Uri) || uri.scheme !== 'file') return false;
      const list = Array.isArray(diagnostics) ? diagnostics : [];
      const lines = list.map((d) => d.line).filter((n) => n > 0);
      const from = lines.length ? Math.min(...lines) : 0;
      const to = Math.max(from, ...list.map((d) => d.endLine || d.line || 0));
      const ref = mentions.refFor(uri.fsPath, { folders: folderPaths(), startLine: from, endLine: Math.min(to, from + 199) });
      if (!ref) return false;
      const doc = (vscode.workspace.textDocuments || []).find((d) => String(d.uri) === String(uri));
      let unsaved = false;
      if (doc && doc.isDirty) {
        if (cfg().get('autosave') !== false) Promise.resolve(doc.save()).catch(() => {});
        else unsaved = true;
      }
      const problems = list.map((d) => ({ ...d, file: uri.fsPath }));
      return toFrontChat((c) => editorAttachments.attachInto(c, { ref, build: (token) => editorAttachments.problemAttachment(problems, token, { unsaved }),
        fallback: mentions.fixDraft(ref, list) }));
    }),
    /* A notebook cell's title bar: the notebook's reference in the box, and the cell, where it is and what it printed
       as a card (src/host/editor-attachments.js), as Claude Code's Add Cell to Chat; "Fix the error in cell <n> of"
       the reference when it printed an error. */
    vscode.commands.registerCommand(`${brand.prefix}.addCellToConversation`, (arg) => {
      const cells = (vscode.workspace.notebookDocuments || []).flatMap((d) => d.getCells());
      const nb = vscode.window.activeNotebookEditor;
      const cell = cells.find((c) => c === arg || (arg && c === arg.cell)) || (nb && nb.selection && !nb.selection.isEmpty ? nb.notebook.cellAt(nb.selection.start) : null);
      if (!cell) { tell('Select a notebook cell first.'); return false; }
      const ref = cell.notebook.uri.scheme === 'file' ? mentions.refFor(cell.notebook.uri.fsPath, { folders: folderPaths() }) : null;
      const decode = (data) => { try { return new TextDecoder().decode(data); } catch (_) { return ''; } };
      const items = cell.outputs.flatMap((o) => o.items || []);
      /* A page that takes no text files gets the cell in a draft, as before. */
      const fallback = () => {
        const outputs = items.filter((i) => /^text\/|stdout|stderr|error/.test(i.mime)).map((i) => {
          const t = decode(i.data);
          if (!/error/.test(i.mime)) return t;
          try { const e = JSON.parse(t); return [e.name, e.message].filter(Boolean).join(': '); } catch (_) { return t; }
        });
        return cellDraft({ index: cell.index, text: cell.document.getText(), outputs, error: items.some((i) => /error/.test(i.mime)), ref: ref ? ref.token : '' });
      };
      const shape = { index: cell.index, id: cell.metadata && cell.metadata.id, dirty: cell.notebook.isDirty === true, file: cell.notebook.uri.fsPath,
        base: path.posix.basename(cell.notebook.uri.path), source: cell.document.getText(), outputs: cell.outputs };
      return toFrontChat((c) => editorAttachments.attachInto(c, { ref, build: (token) => editorAttachments.cellAttachment(shape, token), fallback: fallback() }));
    }),
    /* A failed test's message in the Test Results and the editor: "Fix this test failure in" the test's lines, and
       what failed as a card (src/host/editor-attachments.js), as Claude Code's Fix with Claude Code there. Only a test
       in a workspace folder is referred to, as there. */
    vscode.commands.registerCommand(`${brand.prefix}.fixTestFailure`, (arg) => {
      const msg = arg && arg.message;
      if (!msg) return false;
      const t = arg.test || null;
      const loc = msg.location || null;
      const uri = (t && t.uri) || (loc && loc.uri) || null;
      const range = t && t.uri ? t.range : loc && loc.range;
      const last = range ? (range.end.character === 0 && range.end.line > range.start.line ? range.end.line - 1 : range.end.line) : 0;
      const inFolder = !!uri && uri.scheme === 'file' && !!vscode.workspace.getWorkspaceFolder(uri) && !String(uri.path).split(/[\\/]/).includes('..');
      const ref = inFolder ? mentions.refFor(uri.fsPath, { folders: folderPaths(), startLine: range ? range.start.line + 1 : 0, endLine: range ? last + 1 : 0 }) : null;
      const failure = {
        label: t && t.label ? String(t.label).replace(/^\$\([\w~-]+\) */, '') : '',
        at: loc && loc.uri && loc.range ? `${loc.uri.fsPath}:${loc.range.start.line + 1}` : '',
        message: typeof msg.message === 'string' ? msg.message : msg.message && msg.message.value,
        expected: msg.expectedOutput, actual: msg.actualOutput,
      };
      return toFrontChat((c) => editorAttachments.attachInto(c, { ref, build: (token) => editorAttachments.testAttachment(failure, token), fallback: testFixDraft(ref, failure) }));
    }),
    /* A conflicted file's title bar and the Source Control view's Merge Changes: the files for the agent to resolve, as
       Claude Code's Resolve Merge Conflicts. */
    vscode.commands.registerCommand(`${brand.prefix}.resolveMergeConflicts`, (...args) => {
      const ed = vscode.window.activeTextEditor;
      const given = urisOf(args, (u) => u instanceof vscode.Uri);
      const files = (given.length ? given : ed ? [ed.document.uri] : []).filter((u) => u.scheme === 'file');
      const open = typeof vscode.TabInputTextMerge === 'function' ? vscode.window.tabGroups.all.flatMap((g) => g.tabs)
        .filter((tab) => tab.input instanceof vscode.TabInputTextMerge && files.some((u) => String(u) === String(tab.input.result))) : [];
      /* A warning, as Claude Code's; a Claude Code conversation in front (or none yet, which opens one) is named. */
      if (open.length) {
        const front = usedChat();
        const engine = front && front.conversation ? front.conversation.engine : '';
        warn(`Finish or close the open merge editor first. Choose Don't Save to keep the conflict markers that ${!engine || engine === 'claude' ? 'Claude' : 'the agent'} needs.`);
        return false;
      }
      const refs = files.map((u) => mentions.refFor(u.fsPath, { folders: folderPaths() })).filter(Boolean);
      if (!refs.length) { tell('There is no file to add.'); return false; }
      /* A Claude Code conversation leaves out a file whose path Claude Code would read as another mention, and says
         so, as Claude Code's own command does. */
      return toFrontChat((c) => {
        const kept = c.conversation && c.conversation.engine === 'claude' ? refs.filter((r) => !mentions.misreadByClaude(r.rel)) : refs;
        const left = refs.length - kept.length;
        if (left) tell(`${left === 1 ? '1 file was' : `${left} files were`} not added to the message box. Some paths can\u2019t be @-mentioned, such as one with # or a double quote in it.`);
        if (kept.length) c.compose({ refs: kept, draft: mergeDraft(kept) });
      });
    }),
    vscode.commands.registerCommand(`${brand.prefix}.diffAllowOnce`, (arg) => answerDiff(arg, 'allowOnce')),
    vscode.commands.registerCommand(`${brand.prefix}.diffAllowInProject`, (arg) => answerDiff(arg, 'allowSession')),
    /* A Codex request's diff has the same answer in its card's words. */
    vscode.commands.registerCommand(`${brand.prefix}.diffAllowAllEdits`, (arg) => answerDiff(arg, 'allowSession')),
    vscode.commands.registerCommand(`${brand.prefix}.diffDeny`, (arg) => answerDiff(arg, 'deny')),
    /* A Claude Code request's diff has Claude Code's own two answers in its title bar instead. */
    vscode.commands.registerCommand(`${brand.prefix}.acceptProposedDiff`, (arg) => answerDiff(arg, 'allowOnce')),
    vscode.commands.registerCommand(`${brand.prefix}.rejectProposedDiff`, (arg) => answerDiff(arg, 'deny')),
    /* A Claude Code conversation's changes tab: Show Latest Changes on its title bar, and Review Session Changes for the
       conversation in front (src/host/claude-extras.js). */
    vscode.commands.registerCommand(`${brand.prefix}.refreshSessionChanges`, (uri) => require('./src/host/claude-extras').refreshTab(uri)),
    vscode.commands.registerCommand(`${brand.prefix}.reviewSessionChanges`, () => require('./src/host/claude-extras').reviewActive(vscode)),
    /* One change of a Claude Code request's diff at a time: from the cursor (the editor's context menu), or from the
       bar under the change, which hands over its comment thread. */
    vscode.commands.registerCommand(`${brand.prefix}.acceptChangeAtCursor`, () => require('./src/ui/chat-panel').decideChange(null, true) === ''),
    vscode.commands.registerCommand(`${brand.prefix}.rejectChangeAtCursor`, () => require('./src/ui/chat-panel').decideChange(null, false) === ''),
    vscode.commands.registerCommand(`${brand.prefix}.acceptChange`, (thread) => require('./src/ui/chat-panel').decideChange(thread || null, true) === ''),
    vscode.commands.registerCommand(`${brand.prefix}.rejectChange`, (thread) => require('./src/ui/chat-panel').decideChange(thread || null, false) === ''),
    /* Choose Model for New Conversations: picking a model of an agent other than the one new conversations start in
       makes that agent theirs, as picking it on the New bar does, since the model setting picks no agent. */
    vscode.commands.registerCommand(`${brand.prefix}.chooseModel`, () => models.pick().then((m) => {
      const e = m ? engineOfModel(m) : '';
      if (newAgentOf && newEnginePick.ORDER.includes(e) && e !== newEngine()) { try { newAgentOf.choose(newEnginePick.sourceOf(e)); } catch (_) { /* the bar keeps its own */ } }
      return m;
    }).catch((e) => fail('The models could not be listed', e))),
    vscode.commands.registerCommand(fetcher.COMMAND, () => { usedEngine('opencode'); return fetcher.run(); }),
    vscode.commands.registerCommand(`${brand.prefix}.setBedrockApiKey`, () => settings.setApiKey()),
    vscode.commands.registerCommand(`${brand.prefix}.clearBedrockApiKey`, () => settings.clearApiKey()),
    vscode.commands.registerCommand(`${brand.prefix}.testConnection`, async () => {
      let found = null;
      try { found = await backend.detect(); } catch (e) { return settings.show(settings.describe({ error: e })); }
      plan.checkVersion(found.version);
      try {
        const [list, status] = await Promise.all([backend.listModels('opencode'), backend.bedrockStatus()]);
        return settings.show(settings.describe({ status, models: list, found }));
      } catch (e) { return fail('The connection test failed', e); }
    }),
  );

  const fixes = registerFixActions({ vscode, enabled: () => cfg().get('showFixActions') !== false && vscode.workspace.isTrusted !== false });
  if (fixes) subs.push(fixes);

  /* Codex Settings, Codex's config.toml and its log out (src/host/codex-commands.js). */
  const codexCommands = createCodexCommands({ vscode, backend, conversation: (id) => { const e = manager.get(id); return e ? e.conversation : null; },
    front: () => conversationOf(undefined) || frontId, folder: () => folderPaths()[0] || '', extensionUri: context.extensionUri, log, tell });
  subs.push(...codexCommands.register());

  /* Account and usage for Claude Code conversation `id`: its chat page in front, with the dialog open there. */
  async function openClaudeUsage(id) {
    const chatOf = () => { const e = manager.get(id); return e ? [...chats].find((c) => !c.disposed && c.conversation === e.conversation) : null; };
    if (!chatOf() && !(await openSession(id))) return false;
    for (let i = 0; i < 50; i++) {
      const c = chatOf();
      if (c && c.ready) {
        const p = manager.panelOf(id);
        if (p && typeof p.reveal === 'function') p.reveal(p.viewColumn);
        c.post({ type: 'claudeOpenDialog', kind: 'usage' });
        return true;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  }
  /* The View details and Log out links of Claude Code's part of Account & usage (src/host/claude-account.js). */
  const claudeAccount = require('./src/host/claude-account').createClaudeAccount({ vscode, log, engines: () => backend.engines(), engine: () => backend.engine('claude'),
    openUsage: (id) => openClaudeUsage(id), showLogs: () => vscode.commands.executeCommand(`${brand.prefix}.showLogs`),
    front: () => { const e = frontId ? manager.get(frontId) : null; return e && e.conversation && e.conversation.engine === 'claude' ? frontId : ''; },
    accountChanged: () => claudeAccountChanged() });
  subs.push(...claudeAccount.register());

  /* Show MCP Servers, in an output channel of its own, for the conversation named or the chat tab in front: Codex's
     servers for a Codex conversation, its program's for a Claude Code one, what `agy mcp list` prints for an Antigravity
     one, and otherwise OpenCode's: on OpenCode 2 those its configuration sets for the conversation's folder, without
     their state, as a private server's connections are not those of the conversations', on OpenCode 1
     `opencode mcp list` (src/host/mcp-servers.js). */
  let mcpChannel = null;
  const mcpServers = require('./src/host/mcp-servers').createMcpServers({
    engineOf: (id) => backend.engineOf(id),
    codexText: (id) => codexCommands.mcpText(id),
    claudeText: (id) => {
      const e = manager.get(id);
      return require('./src/host/claude-extras').mcpText(e && e.conversation, { title: String((e && e.conversation && e.conversation.title) || '') });
    },
    /* Made with the others when nothing has needed one yet, as Codex's (src/host/codex-commands.js engine). */
    antigravity: () => {
      try { backend.engines(); } catch (_) { /* none */ }
      return backend.engine('antigravity');
    },
    cwdOf: (id) => { const e = id ? manager.get(id) : null; return (e && e.conversation && e.conversation.cwd) || ''; },
    folder: () => folderPaths()[0] || '',
    openCode2: () => backend.canRename(undefined) === true,
    savedServers: (cwd) => backend.savedData('mcpServers', { cwd }),
    mcpList: () => backend.mcpList(),
  });
  async function showMcp(sessionId) {
    if (!mcpChannel) { mcpChannel = vscode.window.createOutputChannel(`${brand.displayName}: MCP Servers`); subs.push(mcpChannel); }
    const of = typeof sessionId === 'string' && sessionId ? sessionId : (conversationOf(undefined) || frontId);
    const { lines, value } = await mcpServers.shown(of);
    mcpChannel.clear();
    for (const line of lines) mcpChannel.appendLine(line);
    mcpChannel.show(true);
    return value;
  }

  /* What the conversation host and its engines logged since Show Logs last showed it, the programs' standard error among
     it, goes into this log before it is shown (src/host/host-log.js). */
  const hostLog = Object.assign(require('./src/host/host-log').createHostLog({ file: () => path.join(require('../src/agent-host/dirs').dirs().run, 'host.log') }),
    { shownLine: require('./src/host/host-log').shownLine });
  function showHostLog() {
    if (!backend || !backend.usesHost) return;
    const lines = hostLog.newLines();
    if (!lines.length) return;
    channel.appendLine(`The conversation host's log (${hostLog.file()}), since it was last shown here, each line with the time the host wrote it:`);
    for (const l of lines) channel.appendLine(hostLog.shownLine(l));
  }

  /* The Allow and Deny buttons in the title bar of a permission request's diff answer the request and close the
     diff. */
  async function answerDiff(arg, decision) {
    const { answerFromDiff } = require('./src/ui/chat-panel');
    let uri = arg instanceof vscode.Uri ? arg : null;
    if (!uri) { const tab = activeTab(); const input = tab && tab.input; uri = input && (input.modified || input.uri) || null; }
    if (!uri || !answerFromDiff(uri, decision)) { tell('That permission request has already been answered.'); return false; }
    const key = uri.toString();
    const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input && t.input.modified && t.input.modified.toString() === key);
    if (tabs.length) await Promise.resolve(vscode.window.tabGroups.close(tabs)).catch(() => {});
    return true;
  }

  /* On OpenCode 2 the rows are the roots among the records the session list read last, with the titles and the new
     conversations this window has; OpenCode 1 lists them over ACP. Only OpenCode's: they are listed under the OpenCode
     source, and Agent Tower lists the Claude Code and Codex ones under theirs. */
  const openCodeOnly = (rows) => (Array.isArray(rows) ? rows : []).filter((r) => r && (r.engine || backend.engineOf(r.id)) === 'opencode');
  async function linkRows() { return (await openCodeRows('the conversation links')).slice(0, LINK_ROWS); }
  /* OpenCode's root conversations, newest first, as linkRows() gives them; `what` names the reader in the log. */
  async function openCodeRows(what) {
    const overAcp = async () => openCodeOnly(await backend.listSessions({ engines: ['opencode'] }));
    const found = await backend.detect().catch(() => null);
    if (!found || !(found.line >= 2)) return overAcp();
    let records;
    try { records = await sessionIndex.all(); } catch (e) {
      log(`reading OpenCode's records for ${what} failed: ${(e && e.message) || e}`);
      return overAcp();
    }
    const rows = records.filter((r) => !r.parentId).map((r) => ({ id: r.id, title: titleOf(r.id) || r.title, cwd: r.cwd, lastActiveAt: r.lastActiveAt }));
    const listed = new Set(rows.map((r) => r.id));
    for (const s of manager.list()) {
      if (listed.has(s.sessionId) || backend.isChild(s.sessionId) || backend.engineOf(s.sessionId) !== 'opencode') continue;
      rows.push({ id: s.sessionId, title: s.named ? s.title : '', cwd: s.cwd || '', lastActiveAt: s.lastActiveAt || 0 });
    }
    return rows.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
  }

  /* Agent Tower's session list (src/host/session-source.js): OpenCode's own records of this window's folders, and where
     else they are open. The sessions an `opencode run` created are kept in a file every window reads. */
  /* The conversation's detached commands and `opencode run`s; a run gets its session's id and title once that session
     is found. */
  const runSessions = new Map();
  const scanner = detaching.createScanner({
    isOpen: (id) => [...chats].some((c) => !c.disposed && c.conversation && c.conversation.id === id),
    look: (ids) => { for (const c of chats) if (!c.disposed && c.conversation && ids.includes(c.conversation.id)) c.lookForDetached(0); },
  });
  subs.push(scanner);
  async function detachedOf(id) {
    const found = await scanner.of(id, { rootPid: (backend.info() || {}).pid || 0 });
    /* The same reading tells which of the commands it listed before have ended (src/host/detached-ends.js). */
    if (ocEnds) ocEnds.saw(id, found.detached);
    if (!found.runs.length) return found.detached;
    const records = await sessionIndex.all().catch(() => []);
    const runs = found.runs.map((r) => {
      const key = `${r.pid}:${r.startedAt}`;
      const known = runSessions.get(key) || detaching.runSession(r, records, id);
      if (known) runSessions.set(key, known);
      const now = known && records.find((x) => x.id === known.sessionId);
      return { pid: r.pid, command: r.command, startedAt: r.startedAt, sessionId: known ? known.sessionId : '', title: (now && now.title) || (known && known.title) || '' };
    });
    if (runSessions.size > 200) runSessions.clear();
    return { detached: found.detached, runs };
  }

  async function stopCodexWork(id, codex, work) {
    const r = await codex.stop(work);
    log(`stop ${work.kind} ${work.pid || work.id} of ${id}: ${r.ok ? 'stopped' : r.said}`);
    return r;
  }

  /* What the conversation's engine stops itself (src/engines/contract.js stopBackground): `work.id` is the id of the
     background event, or the subagent event's childId. */
  async function stopEngineWork(id, conv, work) {
    /* An OpenCode conversation stops one of its subagents with stopSubagent(), by the subagent's session id. */
    const sub = work.kind === 'subagent' && conv && typeof conv.stopSubagent === 'function';
    if (!conv || (!sub && typeof conv.stopBackground !== 'function')) return { ok: false, said: 'This cannot be stopped from here.' };
    const r = await (sub ? conv.stopSubagent(work.id) : conv.stopBackground(work.id));
    log(`stop ${work.kind} ${work.id} of ${id}: ${r && r.ok ? 'stopped' : (r && r.said) || 'not stopped'}`);
    return r;
  }

  async function stopWork(id, work) {
    const r = await agentStop.stopEntry(work, { sessionId: id, protect: [(backend.info() || {}).pid || 0] });
    scanner.drop();
    log(`stop ${work.kind} ${work.pid || work.id} of ${id}: ${r.ok ? `signalled ${r.signalled.join(' ')}${r.killed.length ? `, killed ${r.killed.join(' ')}` : ''}` : r.said}`);
    return r;
  }

  const sessionIndex = createSessionIndex({ found: () => backend.detect(), paths: () => backend.dataPaths(), store: () => backend.sessionStore(), execFile: childProcess.execFile,
    env: () => require('./src/opencode/server').subcommandEnv(plan.launch(settings.options()).env), readsFile: path.join(paths.root(), 'opencode-reads.json'),
    rowsFile: path.join(paths.root(), 'opencode-rows.json'), statsFile: path.join(paths.root(), 'opencode-stats.json'), log });
  const runsFile = path.join(paths.root(), 'opencode-runs.json');
  const runs = {
    get: () => { try { const v = JSON.parse(fs.readFileSync(runsFile, 'utf8')); return v && v.runs && typeof v.runs === 'object' ? v.runs : {}; } catch (_) { return {}; } },
    set: (v) => {
      const kept = Object.fromEntries(Object.entries(v).sort((a, b) => b[1] - a[1]).slice(0, 2000));
      try { fs.mkdirSync(paths.root(), { recursive: true }); writeAtomic(runsFile, JSON.stringify({ format: 1, runs: kept })); } catch (e) { log(`saving the list of sessions started by opencode run failed: ${e.message}`); }
    },
  };
  const elsewhere = createElsewhere({ stateDir: async () => ((await backend.dataPaths()) || {}).state || '', active: () => sessionIndex.active(),
    execFile: childProcess.execFile, memory: runs, ours: (id) => manager.has(id) });
  /* The OpenCode pages of this window whose conversation an `opencode run` outside Agent Tower writes, held until it
     ends and then read again, and those that lack a turn OpenCode's records have (src/opencode/outside.js). */
  const outside = createOutside({ writers: (ids) => elsewhere.writers(ids), stamp: () => sessionIndex.stamp(), records: () => sessionIndex.all(),
    busy: (id) => { const s = manager.snapshot(id); return !!s && (s.activity === 'working' || s.activity === 'waiting'); },
    /* The session list (sessionSource below) reads the processes again as a page is held by the run and as it lets
       go of the conversation. */
    began: () => sessionSource.processesChanged(), ended: () => sessionSource.processesChanged(), log });
  subs.push(outside);
  /* Each page of the conversation is read again once, with the history read for all of them. */
  const readingAgain = new Map();
  function followOutside(id, conv, chat) {
    const newest = (events) => (Array.isArray(events) ? events : []).reduce((m, e) => Math.max(m, Number(e && e.at) || 0), 0);
    let upTo = newest(conv.saved && conv.saved.events);
    const offEvents = conv.on((ev) => { const at = Number(ev && ev.at) || 0; if (at > upTo) upTo = at; });
    const readAgain = () => {
      if (chat.disposed) return;
      if (!readingAgain.has(id)) {
        readingAgain.set(id, Promise.resolve().then(() => conv.reload()).then((events) => { conv.saved = historyFor(events); return conv.saved.events; })
          .finally(() => readingAgain.delete(id)));
      }
      readingAgain.get(id).then((events) => {
        if (chat.disposed) return;
        upTo = Math.max(upTo, newest(events));
        chat.replaceHistory(events);
      }, (e) => log(`reading ${id} again for what another program wrote: ${(e && e.message) || e}`));
    };
    const f = outside.follow(id, {
      held: (place) => chat.hold({ text: require('./src/host/chat-editor').heldText(place.label, 'opencode'), retry: true }, () => f.check()),
      released: () => { chat.release(); readAgain(); idleTurns.kick(id); },
      behind: () => readAgain(),
      shownUpTo: () => upTo,
    });
    return () => { offEvents(); f.dispose(); };
  }
  const sessionSource = createSessionSource({
    index: sessionIndex, elsewhere, manager, git: createGitInfo(),
    ours: (id) => manager.has(id),
    isOpenCode: (id) => { const e = backend.engineOf(id) || hostEngine(id); return !e || e === 'opencode'; },
    holder: (id) => locks.holder(id),
    locked: () => locks.locked(),
    otherWindows: () => windows.readAll(),
    /* A conversation whose tab or window closed during a turn runs on in the conversation host, where Stop... reaches it
       once it has opened here with no page. */
    hosted: async () => hostStates('opencode'),
    goesOn: (id) => outlivesPage(id), hostUnshown, openUnshown: (id) => openUnshown(id),
    steward: (id) => supervisorMarks.has(id),
    onPoll: () => supervisorMarks.check(),
    open: (id, where, how) => openSession(id, where, { fromList: true, ...placeHow(how) }),
    firstPlace: () => (preferredLocation.get() === 'sidebar' ? 'sidebar' : 'tab'),
    /* This source's conversations are OpenCode's, whatever New Conversation would start: Agent Tower records a
       temporary one under this source's id. */
    create: (where, opts) => createFor('opencode', opts, () => newConversationId({ ...placeHow(opts), ...chosenHow(opts), ...folderHow(opts), ...(opts && opts.temporary === true ? { temporary: true } : {}), engine: 'opencode', where })),
    pickModel,
    canRename: () => backend.canRename(),
    rename: (id, title) => renameConversation(id, title),
    records: titleRecords,
    remove: (id, opts) => removeConversation(id, opts),
    scratchOf: (id) => workplan.scratchDir(id),
    temporary: temps,
    removeTemporary: temporary.remover({
      deleteSession: (id) => backend.deleteSession(id),
      removePlan: (id) => workplan.removePlan(id),
      removeScratch: (id) => workplan.removeScratch(id),
      lockFile: (id) => locks.file(id),
      held: (id) => !!locks.holder(id) || locks.held().includes(id),
      forget: (id) => forgetDeleted(id),
      log,
    }),
    tabbed: (id) => chatTabs(id).length > 0 || sidebar.current() === id,
    closeTabs: (id) => closeShown(id),
    canFork: (id) => backend.canFork(id),
    fork: async (id) => { const f = await backend.forkSession(id); copyMade(id, f); titleRecords.noteCreated(f.id); folders.set(f.id, f.cwd); log(`forked ${id} as ${f.id}`); return openSession(f.id); },
    markViewed: (id, idle) => sessionIndex.view(id, idle),
    stats: (from, to, zone) => sessionIndex.stats(from, to, zone),
    models: () => models.state(),
    providerName: (id) => PROVIDER_NAMES[id] || id,
    timeZone: () => timeZone,
    canDownload: () => require('./src/opencode/download').available(),
    configuredOpenCode: openCodeConfigured,
    missingNoted: () => openCodeUsed || wantedOpenCode(),
    commands: { download: `${brand.prefix}.downloadOpenCode`, logs: `${brand.prefix}.showLogs`, install: INSTALL_AGENT },
    /* What OpenCode's records say of each conversation: its folder, which opens it without asking OpenCode for it, its
       title, which names its tab after a reload, and for one open here a newer title or time. */
    programRuns: (id) => programRunsHere(id),
    /* Stop... on a row stops each command the conversation moved to the background as its Agent map's Stop does. */
    stopCommand: (id, entry) => (detaching.supported() ? stopWork(id, { kind: 'command', id: String(entry.id || ''), pid: Number(entry.pid) || 0, startMs: 0 })
      : Promise.resolve({ ok: false, said: 'Its background commands can be stopped from here only on Linux.' })),
    noted: (records) => {
      outside.noted(records);
      noteRename();
      titleRecords.noteListed(records);
      for (const r of records) {
        if (r.cwd) folders.set(r.id, r.cwd);
        if (r.title) titles.set(r.id, r.title);
      }
      manager.update(records.map((r) => ({ id: r.id, title: r.title, lastReplyAt: r.lastReplyAt, lastActiveAt: r.lastActiveAt })));
      editor.retitleFailed();
      titlesLearned();
    },
    log,
  });
  subs.push(sessionSource, manager.onDidChange((e) => sessionSource.touched(e && e.sessionId)),
    backend.onDidChangeSessions((e) => sessionSource.touched(e && e.sessionId)));
  sessionListChanged = () => sessionSource.changed();
  /* The conversation host's conversations, read from its state file: the list follows a turn that runs with no page of it
     here, and a window that closes, as they happen (src/host/host-states.js); with the setting off too, for the ones the
     host still runs (hostStates). */
  const hostChanged = new vscode.EventEmitter();
  subs.push(hostChanged);
  subs.push(require('./src/host/host-states').watchHost({ instancesDir: require('../src/agent-host/dirs').dirs().instances,
    readStates: require('../src/agent-host/state').readStates, onChange: () => { sessionSource.touched(); hostChanged.fire(); } }));
  /* A stop of the conversation host takes the grey off the New bar's icons, and a start puts back what a look finds. */
  subs.push(hostChanged.event(() => installs.hostChanged()));

  /* Agent Tower. Everything above works the same when Agent Tower is not installed or turns down this registration. */
  let logo;
  link = ap.createAgentTowerSource({
    manager,
    goesOn: (id) => outlivesPage(id),
    programRuns: (id) => programRunsHere(id),
    restored: (id) => restoredTab(id),
    /* Those of OpenCode's records, read only while a tab of no other agent's conversation is restored here. */
    restoredConversations: async () => {
      const ids = restoredIds().filter((id) => {
        const e = engineKnown(id) || hostEngine(id) || (tabRecord.atStart.find((t) => t.sessionId === id) || {}).engine || '';
        return !e || e === 'opencode';
      });
      if (!ids.length || !openCodeUsed) return [];
      const records = await sessionIndex.all().catch(() => []);
      return (Array.isArray(records) ? records : []).filter((r) => r && ids.includes(r.id) && !r.parentId)
        .map((r) => ({ sessionId: r.id, title: r.title, cwd: r.cwd, lastActiveAt: r.lastActiveAt }));
    },
    load: (id) => loadTab(id),
    hostUnshown,
    openUnshown: (id) => openUnshown(id),
    sidebarFront: () => sidebar.visibleOne(),
    sidebarAhead: () => sidebar.aheadOne(),
    onDidChangeSidebar: (fn) => sidebar.onDidChangeLook(fn),
    isOwn: (id) => { const e = backend.engineOf(id) || hostEngine(id); return !e || e === 'opencode'; },
    deliver: (id, text) => deliverHere(id, text),
    planDir: () => workplan.planDir(),
    planPath: (id) => workplan.planPath(id),
    brief: () => plan.brief(),
    planNotice: () => plan.planNotice(),
    logo: () => {
      if (logo === undefined) {
        const files = logoFiles(context.extensionPath, 'opencode');
        logo = files ? { light: vscode.Uri.file(files.light), dark: vscode.Uri.file(files.dark) } : null;
      }
      return logo;
    },
    /* Its rows in the session list draw its chat tabs' icons, each state's. */
    rowIcons: () => listIconsOf('opencode'),
    onDidChangeRowIcons: (fn) => installs.onDidChange(fn),
    /* A chat tab with no page of the conversation, as one VS Code restored and has not shown since, comes to the front
       as openSession() brings it. */
    reveal: async (id) => {
      const p = manager.panelOf(id);
      if (p) { bringForward(p); return true; }
      return chatTabs(id).length > 0 ? (await openSession(id)) === true : false;
    },
    openHere: (id, how) => openSession(id, 'tab', placeHow(how)),
    shownIn,
    prefill: (id, text, deadline) => prefill(id, text, deadline),
    trusted: () => vscode.workspace.isTrusted,
    hidden: (id) => backend.isChild(id),
    /* Only once OpenCode has been used here: reading its list looks for OpenCode, which a window that never used it
       should not do. */
    stoppedWithPlans: async () => {
      if (!openCodeUsed) return [];
      const records = await sessionIndex.all().catch(() => []);
      const dir = workplan.planDir();
      return (Array.isArray(records) ? records : []).filter((r) => r && r.id && !r.parentId && !manager.has(r.id) && fs.existsSync(path.join(dir, `${r.id}.json`)))
        .map((r) => ({ sessionId: r.id, title: r.title, cwd: r.cwd, lastActiveAt: r.lastActiveAt }));
    },
    allConversations: () => windows.readAll(),
    timeZone: () => timeZone,
    sessions: sessionSource,
    seenInList,
    messages: {
      madeRequest: (id, kind, text, details) => messageChecks.madeRequest(id, kind, text, details),
    },
    supervise: { madeRequest: (id, kind, text, details) => superviseChecks.madeRequest(id, kind, text, details) },
    supervises: () => supervisesWith('opencode'),
    setModel: (id, args) => modelChanges.setModel(id, args),
    steward: (id) => supervisorMarks.has(id),
    log,
  });
  subs.push(link, manager.onDidChange(() => link.changed()), plan.onDidChangeNotice(() => link.noticeChanged()),
    manager.onDidChange(() => messageChecks.forget(manager.ids())), manager.onDidChange(() => superviseChecks.forget(manager.ids())));
  const stewards = createStewards({
    dir: () => workplan.planDir(),
    /* Also the OpenCode conversations whose agents go on in the conversation host with no window showing them: their
       handoffs reach their leads, and their lead files stay current. */
    ids: () => [...new Set([...manager.ids(), ...hostUnshownOf('opencode').map((r) => r.sessionId)])],
    title: (id) => { const s = manager.snapshot(id); if (s) return plainTitle(s.title); const h = hostUnshownOf('opencode').find((r) => r.sessionId === id); return h ? plainTitle(h.title) : ''; },
    /* A Claude Code or Codex conversation's supervisors are under that agent's source. */
    sourceOf: (id) => { const a = engineAgents.AGENTS.find((x) => x.engine === backend.engineOf(id)); return a ? a.id : ''; },
    log,
  });
  subs.push(stewards, manager.onDidChange(() => stewards.opened()), hostChanged.event(() => stewards.opened()));
  supervisorsOf = (id) => stewards.supervisorsOf(id);
  subs.push(stewards.onDidChange(() => { for (const fn of [...supervisorsMoved]) { try { fn(); } catch (_) { /* the others still run */ } } }));
  subs.push(stewards.onDidChange(() => supervisorMarks.check()),
    supervisorMarks.onDidChange(() => {
      link.changed(); sessionSource.changed(); stateChanged();
      if (engineSources && typeof engineSources.stewardsChanged === 'function') engineSources.stewardsChanged();
    }));
  /* The notices already sent are kept in this extension's global storage, so a reload does not send them again. */
  const unwatched = createUnwatched({
    dir: () => workplan.planDir(),
    planDir: (id) => planDirOf(id),
    engineOf: (id) => backend.engineOf(id) || '',
    sourceOf: (id) => { const a = engineAgents.AGENTS.find((x) => x.engine === backend.engineOf(id)); return a ? a.id : ''; },
    store: () => path.join(context.globalStorageUri.fsPath, 'unwatched-waits'),
    ids: () => manager.ids().filter((id) => manager.panelOf(id)),
    snapshot: (id) => manager.snapshot(id),
    title: (id) => { const s = manager.snapshot(id); return s ? plainTitle(s.title) : ''; },
    seesDetached: () => detaching.supported(),
    log,
  });
  subs.push(unwatched);
  /* set_title requests from conversations open here (src/host/retitle.js). */
  /* One for each agent, reading that agent's plan folder. */
  const ofEngine = (engine) => () => manager.ids().filter((id) => backend.engineOf(id) === engine);
  /* In the conversation host a conversation whose tab closed asks for a title with no window showing it (src/host/retitle.js). */
  const hostRetitles = inHost ? { inHost: (id) => hostUnshown(id), openUnshown: (id) => openUnshown(id), letGo: (id) => manager.letGo(id) } : {};
  const retitleWatchers = { opencode: createRetitles({
    ...hostRetitles,
    dir: () => workplan.planDir(),
    ids: ofEngine('opencode'),
    rename: (id, title) => renameConversation(id, title),
    records: titleRecords,
    storedTitle: async (id) => { const r = await sessionIndex.find(id); return r ? r.title : null; },
    strip: (title) => plainTitle(title),
    log,
  }) };
  for (const a of engineAgents.AGENTS) {
    retitleWatchers[a.engine] = createRetitles({ ...hostRetitles, engine: a.engine, dir: () => engineAgents.planDirFor(a), ids: ofEngine(a.engine),
      rename: (id, title) => renameConversation(id, title), records: titleRecords, strip: (title) => plainTitle(title),
      elsewhere: (id) => openedElsewhere.get(id) || '', log,
      /* A Claude Code conversation run in a terminal or by claude --bg asks through its transcript (src/host/retitle.js). */
      ...(a.engine === 'claude' ? { transcriptOf: (id) => require('../src/engines/claude/sessions').transcriptOf(id, { env: { ...process.env, CLAUDE_CONFIG_DIR: a.home(process.env, os.homedir()) } }) } : {}),
      /* And a Codex conversation no window shows through its rollout, where the call is confirmed. */
      ...(a.engine === 'codex' ? { rolloutOf: ((files) => (id) => files.of(id))(require('./src/host/rollout-file').createRolloutFiles({ home: () => a.home(process.env, os.homedir()) })) } : {}) });
  }
  const retitles = {
    track: (id, conv, events) => { const w = retitleWatchers[backend.engineOf(id) || hostEngine(id)]; return w ? w.track(id, conv, events) : () => {}; },
  };
  for (const w of Object.values(retitleWatchers)) { subs.push(w, manager.onDidChange(() => w.opened())); w.opened(); }
  /* What this window has open, for the other windows' listAllConversations(); rewritten a moment after it changes. */
  const windows = createWindowStates({ dir: path.join(paths.root(), 'windows'), list: () => link.conversations(), log });
  let stateSoon = null;
  const stateChanged = () => { if (!stateSoon) stateSoon = setTimeout(() => { stateSoon = null; windows.write(); }, 250); };
  subs.push(manager.onDidChange(stateChanged), { dispose: () => { clearTimeout(stateSoon); windows.dispose(); } });
  /* The window entry Agent Tower reads to see what other windows have open (src/shared/window-entries.js): this
     window's open conversations and, as pageAt, when a chat page last reported in, to the half minute: the readers
     allow five minutes, and a page that reports in again within the same half minute leaves the entry as it was. It
     is offered when the conversations or the tabs change and every half minute; the publisher writes it when it has
     changed, and otherwise once a minute. */
  /* This window's entry in each agent's plan folder, listing the conversations of that agent shown here: OpenCode's
     always; Claude Code's and Codex's while its home folder exists. A switch that moves an agent's plan folder moves
     the entry with it. A chat tab VS Code restored and has not shown since counts as shown, as it does in this
     window's own list (src/host/window-sessions.js), under the agent this window knows for it or its tab's record
     kept. */
  const recordedEngine = (id) => (tabRecord.atStart.find((t) => t.sessionId === id) || {}).engine || '';
  const pagelessTabs = () => vscode.window.tabGroups.all.flatMap((g) => g.tabs)
    .filter((t) => ap.isChatTab(t) && !editor.resolved(t.input.uri)).map((t) => ap.sessionOfUri(t.input.uri)).filter(Boolean);
  const entryOf = (engine) => () => ({ name: vscode.workspace.name || '',
    pageAt: pageHeardAt ? pageHeardAt - (pageHeardAt % PAGE_AT_STEP_MS) : undefined,
    folders: (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath),
    sessions: windowSessions.shownSessions(engine, {
      open: manager.ids().filter((id) => manager.panelOf(id)).map((id) => ({ id, engine: backend.engineOf(id) })),
      tabs: pagelessTabs(), engineOf: (id) => engineKnown(id) || hostEngine(id) || recordedEngine(id) }) });
  const entryPlaces = [{ engine: 'opencode', dir: () => workplan.planDir() },
    ...engineAgents.AGENTS.map((a) => ({ engine: a.engine, dir: () => engineAgents.planDirFor(a),
      home: () => a.home(process.env, require('os').homedir()) }))];
  const publishers = new Map();
  const writeEntry = () => {
    for (const place of entryPlaces) {
      let dir = '';
      try {
        const kept = !place.home || fs.existsSync(place.home());
        dir = kept ? place.dir() : '';
      } catch (_) { dir = ''; }
      const was = publishers.get(place.engine);
      if (was && was.dir !== dir) { windowEntries.withdraw(was.dir, process.pid, ownDomain()); publishers.delete(place.engine); }
      if (!dir) continue;
      if (!publishers.has(place.engine)) publishers.set(place.engine, { dir, write: windowEntries.publisher(dir, entryOf(place.engine), { log, domain: ownDomain() }) });
      publishers.get(place.engine).write();
    }
  };
  /* Also reads the supervisors' table, for a window whose session list never reads rows. */
  const entryTimer = setInterval(() => { writeEntry(); supervisorMarks.check(); }, 30000);
  if (entryTimer.unref) entryTimer.unref();
  subs.push(manager.onDidChange(() => writeEntry()), vscode.window.tabGroups.onDidChangeTabs(() => writeEntry()),
    { dispose: () => { clearInterval(entryTimer); for (const p of publishers.values()) windowEntries.withdraw(p.dir, process.pid, ownDomain()); publishers.clear(); } });
  writeEntry();
  /* The token mode decides whether the conversations keep a brief, which Agent Tower reads with their list. */
  subs.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('agentTower.tokenMode')) link.changed(); }));
  subs.push(vscode.window.tabGroups.onDidChangeTabs(() => link.tabsChanged(activeTab())));
  subs.push(vscode.window.tabGroups.onDidChangeTabs(() => noteRename()));
  const agentTower = { accepted: false, code: 'pending', reason: '' };
  /* For Agent Tower's own window tests (AGENT_TOWER_CHAT_TEST_CONTROL with AGENT_TOWER_CHAT_TEST_SOURCES_OFF): these
     pages register none of their sources when they start, so that the tests' stand-ins hold the ids from the first,
     also after a reload; the test handle's start() registers them. */
  const sourcesOff = !!process.env.AGENT_TOWER_CHAT_TEST_CONTROL && !!process.env.AGENT_TOWER_CHAT_TEST_SOURCES_OFF;
  const registered = ap.register(link.source, { log, core }).then((r) => {
    Object.assign(agentTower, { accepted: r.accepted, code: r.code, reason: r.reason });
    if (r.registration) {
      /* A registration that comes after the source was given up (openCodeSource.dispose() below) goes again at once. */
      if (running && !running.sourcesOff) running.registration = r.registration; else r.registration.dispose();
      link.refocus();
      planBar.attach(r.core);
      links.attach(r.core);
      stewards.attach(r.core);
      unwatched.attach(r.core);
      /* Agent Tower reads the features again with the next list it builds. */
      if (temps.attach(r.core)) sessionSource.changed();
    } else if (core) {
      /* With no OpenCode source registered from here, the pages still show the plans and links that other sources
         give. */
      planBar.attach(core);
      links.attach(core);
    }
    return vscode.commands.executeCommand('setContext', CONTEXT_AGENT_TOWER, r.accepted);
  }).catch((e) => log(`Agent Tower registration failed: ${(e && e.message) || e}`));
  /* Registers these pages' Claude Code and Codex conversations with Agent Tower. The window tests give the two ids up
     while stand-in sources register them, and take them back after (engineSources in the
     tests' handle). */
  let engineSources = null;
  const startEngineSources = () => {
    if (!core || engineSources) return !!engineSources;
    try {
      engineSources = require('./src/host/engine-source').registerAll({ vscode, core, backend, manager, seenInList,
        deleteRefusal: deleteRefusalHere,
        open: (id, where, how) => openSession(id, where, { fromList: true, ...placeHow(how) }),
        firstPlace: () => (preferredLocation.get() === 'sidebar' ? 'sidebar' : 'tab'),
        /* The editor title bar's New Codex Conversation shows where Codex's program was found. */
        programFound: (engine, found) => {
          if (engine !== 'codex') return;
          Promise.resolve(vscode.commands.executeCommand('setContext', 'agentTower.chat.codexFound', found === true)).catch(() => {});
          if (codexFoundNow !== (found === true)) { codexFoundNow = found === true; codexCmds.foundChanged(); }
        },
        restored: (id) => restoredTab(id), load: (id) => loadTab(id), official: (id) => officialHere(id),
        officialThreads: () => officialTabs.officialTabs(vscode).filter((t) => t.engine === 'codex' && t.thread).map((t) => t.thread), hostEngine, hostUnshown, planAsks: (id) => planAsks.asks(manager.snapshot(id)), openUnshown: (id) => openUnshown(id),
        /* What Claude Code's and Codex's lists say of each conversation: its title, which names its tab after a reload
           and while it reports none of its own, as OpenCode's records do (noted, below). */
        noted: (rows) => noteRows(rows),
        programRuns: (id) => programRunsHere(id),
        closeTabs: (id) => closeShown(id), shownIn, goesOn: (id) => outlivesPage(id), sidebarFront: () => sidebar.visibleOne(), sidebarAhead: () => sidebar.aheadOne(), onDidChangeSidebar: (fn) => sidebar.onDidChangeLook(fn),
        /* The sidebar's conversation for its empty view, before its first message: neither list has it. */
        sidebarStandby: () => sidebar.standbyOne(),
        bringForward: (p) => bringForward(p), fork: (id) => forkWhole(id).then((f) => !!f && f.opened),
        create: (engine, where, opts) => createFor(engine, opts,
          () => newConversationId({ temporary: !!(opts && opts.temporary === true), engine, where, keepsOwn: true, ...placeHow(opts), ...chosenHow(opts), ...folderHow(opts) })), isChatTab: ap.isChatTab, sessionOfUri: ap.sessionOfUri,
        pickModel,
        /* For the sources' temporary conversations: the engine's record of them (src/host/temporary.js), and what this
           window forgets of one it has deleted. */
        temporary: (engine) => temporaries.of(engine),
        forget: (id) => forgetDeleted(id),
        /* A conversation deleted from the list, with the sub-agents deleted with it: how they were looked at goes too. */
        dropped: (ids) => { viewRecord.drop(ids); bookmarkStore.drop(ids); },
        folders: () => (vscode.workspace.workspaceFolders || []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath),
        messages: {
          madeRequest: (id, kind, text, details, ctx) => messageChecks.madeRequest(id, kind, text, details, ctx),
          draft: (id, text, deadline) => draftMessage(id, text, deadline),
        },
        /* A Claude Code conversation's page in a folder Claude Code does not trust takes nothing delivered to it until the
           user answers there, but the user's own answer, which waits in its box (ChatPanel holdsForTrust). */
        trustHeld: (id) => {
          const chat = [...chats].find((c) => !c.disposed && c.conversation && c.conversation.id === id);
          return chat && typeof chat.holdsForTrust === 'function' ? chat.holdsForTrust() : false;
        },
        supervise: { madeRequest: (id, kind, text, details) => superviseChecks.madeRequest(id, kind, text, details) },
        supervises: (engine) => supervisesWith(engine),
        prefill: (id, text, deadline) => prefill(id, text, deadline),
        steward: (id) => supervisorMarks.has(id),
        setModel: (id, args) => modelChanges.setModel(id, args),
        records: titleRecords,
        /* Claude Code's plugin runs its hooks on Node, so its plans have no row above them. Codex's plugin has its own
           row: the install, the hooks to trust (src/host/codex-work-plan.js planNotice); Antigravity's has one while agy
           keeps the plugin off for a review of its hooks (src/host/antigravity-work-plan.js planNotice). */
        onDidChangeHost: hostChanged.event,
        /* What the conversation host's state file says of each Claude Code and Codex conversation it runs, for the rows
           no page of this window shows, as for the OpenCode source. */
        hosted: async (engine) => hostStates(engine),
        planNotice: (engine) => (engine === 'codex' ? codexPlan.planNotice() : engine === 'antigravity' ? antigravityPlan.planNotice() : null),
        /* Claude Code's, Codex's and Antigravity's plugins keep a brief while the token mode gives them the plan and the
           brief. */
        brief: (engine) => require('./src/host/plan-brief').keepsBrief(engine, { claudePlan, codexPlan,
          settingsValues: require('../src/engines/codex/plugin').settingsValues, antigravityPlan }),
        /* Where a work plan runs in an agent (src/engines/registry.js workPlan), Codex's and Antigravity's plugins can
           still be off: those two have a plan to read, and a supervisor's request to confirm, only while their plugin
           runs (codexPlanOn, src/host/antigravity-work-plan.js planOn). */
        planOn: (engine, full) => {
          const d = engineRegistry.byId(engine);
          if (d && !d.workPlan) return false;
          return Object.prototype.hasOwnProperty.call(pluginPlanOn, engine) ? pluginPlanOn[engine](full) : true;
        },
        onDidChangePlanOn: (fn) => {
          const both = [codexPlanOnChanged.event(fn), antigravityPlan.onDidChange(fn)];
          return { dispose() { for (const d of both) d.dispose(); } };
        },
        onDidChangePlanNotice: (fn) => {
          const subs = [plan.onDidChangeNotice(fn), codexPlan.onDidChangeNotice(fn), antigravityPlan.onDidChange(fn)];
          return { dispose() { for (const s of subs) s.dispose(); } };
        },
        /* While another extension's copy of the work plan plugin keeps the plans, they are read from its folder. */
        plansFrom,
        onDidChangePlansFrom: (fn) => {
          const subs = [claudePlan.onDidChangePlansFrom(fn), codexPlan.onDidChangePlansFrom(fn)];
          return { dispose() { for (const s of subs) s.dispose(); } };
        },
        missingNoted: (engine) => (engine === 'codex' ? codexUsed || codexCmds.codexWanted()
          : engine === 'antigravity' ? antigravityUsed || String(engineSetting() || '') === 'antigravity' : true),
        onDidChangeMissingNoted: (fn) => {
          const both = [codexUsedChanged.event(fn), codexCmds.onDidChangeWanted(fn), programsMoved.event(fn)];
          return { dispose() { for (const d of both) d.dispose(); } };
        },
        logo: (engine) => {
          const files = logoFiles(context.extensionPath, engine);
          return files ? { light: vscode.Uri.file(files.light), dark: vscode.Uri.file(files.dark) } : null;
        },
        /* Their rows in the session list draw their chat tabs' icons, each state's. */
        rowIcons: (engine) => listIconsOf(engine),
        onDidChangeRowIcons: (fn) => installs.onDidChange(fn),
        log });
    } catch (e) { log(`registering the Claude Code and Codex conversations failed: ${(e && e.message) || e}`); engineSources = null; }
    return !!engineSources;
  };
  const stopEngineSources = () => {
    const was = engineSources;
    engineSources = null;
    if (was) { try { was.dispose(); } catch (_) { /* gone */ } }
    return true;
  };
  if (!sourcesOff) startEngineSources();
  subs.push({ dispose: stopEngineSources });
  /* The Claude Code conversations the session list keeps are kept from Claude Code's transcript cleanup too
     (src/host/claude-keep.js). */
  if (core) {
    subs.push(require('./src/host/claude-keep').createClaudeKeep({ core, engine: () => backend.engine('claude'),
      folders: () => (vscode.workspace.workspaceFolders || []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath),
      listSessions: async (folders) => ((await backend.listSessions({ folders, engines: ['claude'] })) || []).filter((r) => r && r.engine === 'claude'),
      marginDays: () => vscode.workspace.getConfiguration('agentTower.sessions').get('claudeCleanupMarginDays'),
      trusted: () => vscode.workspace.isTrusted !== false, log }));
  }

  /* The Claude Code engine's editor tools: this window answers for the conversations its chat pages show. */
  subs.push(require('./src/host/claude-ide').answerEditorRequests({ vscode, engine: () => backend.engine('claude'),
    shows: (id) => [...chats].some((c) => c.conversation && c.conversation.id === id), log }));
  /* The files this window's editor saves, creates, deletes and renames, which the Claude Code engine leaves out of the
     files a conversation's command changed meanwhile. */
  subs.push(require('./src/host/claude-editor-files').tellEditorFiles({ vscode, engine: () => backend.engine('claude'), log }));
  /* The Python environments of this window's folders, for the programs the Claude Code engine starts. */
  subs.push(require('./src/host/claude-python').reportPythonEnvironments({ vscode, engine: () => backend.engine('claude'), section: brand.prefix, log }));
  /* The chat pages draw auto mode's Continue / Stop card: the Claude Code engine is told so, for the programs it starts. */
  subs.push(require('./src/host/claude-extras').announceDialogs({ engine: () => backend.engine('claude'), log }));
  running = { manager, backend, registration: null, sourcesOff, recall, idleTurns };
  /* With the package's build id after the version, which tells apart two packages of the same version
     (src/build-id.js). */
  const version = context.extension ? context.extension.packageJSON.version : '';
  const built = require('../src/build-id').id();
  log(`activated${version ? ` ${version}` : ''}${built ? `, build ${built}` : ''}`);
  if (process.env.AGENT_TOWER_CHAT_TEST_CONTROL) {
    return { agentTower, registered, conversations: () => manager.list(), sessions: () => backend.listSessions().then((rows) => rows.map((r) => { const here = manager.snapshot(r.id); return { ...r, title: (here && here.title) || r.title }; })), isChild: (id) => backend.isChild(id),
      source: link.source, locks: () => locks.held(), settings: () => settings.options(), ready: settings.ready, windowFile: windows.file,
      send: (id, text) => manager.send(id, text), rename: (id, title) => renameConversation(id, title).then(() => true), snapshot: (id) => manager.snapshot(id), replyFile: (id) => replies.fileOf(id),
      modelFile: (id) => modelFiles.fileOf(id),
      stewardFile: (id) => stewards.fileOf(id), stewardsWatching: () => stewards.watching(),
      supervisors: () => supervisorMarks.list(),
      unwatched: { check: (at) => unwatched.check(at), file: (id) => unwatched.recordFile(id), timing: () => unwatched.timing() },
      temporary: (id) => { const t = temporaries.forId(id); return { supported: t.supported(), marked: temporaries.is(id), registered: t.registered(id) }; },
      told: () => told.slice(), sound: () => soundOn, links: () => links.list(), infoRows: (id) => infoRows(id), mcp: () => showMcp(), chats: () => chats.size,
      zoneFile: () => hookSettings.zoneFile(workplan.planDir(), machineName()), plan: () => ({ values: plan.values(), python: plan.python, notice: plan.planNotice(), dir: workplan.planDir(), launch: plan.launch(settings.options()).env }),
      backendInfo: () => backend.info(), usesHost: () => backend.usesHost, hostStarts: () => backend.hostStarts(), downloadOffered: () => fetcher.offered,
      /* Resolves with the agent the last look for auto's agent found (lookAuto), once it is done. */
      autoLook: () => looked,
      /* For tests: the program the sign-in terminal runs in place of the OpenCode found ('' to run that one), and how many
         times the sign-in ran. */
      loginProgram: (p) => { loginProgram = String(p || ''); return true; }, logins: () => ({ ...logins }),
      /* The mode remembered from the last Claude Code conversation started ('' for none); with `mode`, remembers that
         mode instead ('' to forget it), so that a test step can start from the state a window has when nothing was
         chosen before it. */
      claudeLastMode: (mode) => (mode === undefined ? String(context.globalState.get(CLAUDE_MEMO.lastMode) || '') : Promise.resolve(context.globalState.update(CLAUDE_MEMO.lastMode, mode || undefined)).then(() => true)),
      /* The same for the OpenCode model new OpenCode conversations take while no model is set for them, the first of
         Recent models (src/host/models.js KEPT_KEY), which is the last one used (src/engines/start-choice.js): a model
         given goes first, '' empties the list and forgets the last one used. */
      openCodeKept: (model) => (model === undefined ? lastOpenCodeModel(context.globalState)
        : Promise.resolve(model ? keepOpenCodePick(context.globalState, { model })
          : Promise.resolve(context.globalState.update(OPENCODE_KEPT, undefined)).then(() => startKept.clear('opencode'))).then(() => true)),
      /* Resolves true once what this window does to its chat tabs a moment after it starts is done: the tabs VS Code did
         not restore are open again, and the messages closed windows kept for the conversations of its tabs went. */
      startTabs: () => Promise.all([reopenedAtStart, unsentAtStart]).then(() => true),
      /* The session ids of the chat tabs VS Code did not restore that the record of the window's chat tabs opened again
         a moment after the start (src/host/tab-record.js), [] before then. */
      droppedTabs: () => droppedOpened.slice(),
      /* The ask for a token mode on the chat pages: { on } turns on or off whether a page's message raises it, { start }
         writes the first-install record of the core's token mode (src/token-choice.js START_KEY), such as 'new' to have
         the mode asked for again; resolves to { on, start, ask }, ask being what the pages are told. */
      tokenAsk: async (o = {}) => {
        if (o && typeof o.on === 'boolean') tokenAskOn = o.on;
        if (o && typeof o.start === 'string') await context.globalState.update(TOKEN_MODE_START, o.start || undefined);
        const ask = core && core.tokenAsk ? core.tokenAsk : null;
        return { on: tokenAskOn, start: context.globalState.get(TOKEN_MODE_START) || '', ask: ask ? ask.now() : null };
      },
      engineSources: { dispose: () => stopEngineSources(), start: () => startEngineSources() },
      /* The same for the OpenCode source: Agent Tower's own window tests give its id to a stand-in OpenCode
         source. The plan bar, the links and the rest attached at the first registration stay attached. */
      openCodeSource: {
        dispose: () => {
          const r = running && running.registration;
          if (running) { running.registration = null; running.sourcesOff = true; }
          if (r) { try { r.dispose(); } catch (_) { /* gone */ } }
          return true;
        },
        start: () => {
          if (running) running.sourcesOff = false;
          if (!running || running.registration || !core) return !!(running && running.registration);
          let r = null;
          try { r = core.registerSource(link.source); } catch (e) { log(`registering again failed: ${(e && e.message) || e}`); }
          if (r && r.accepted && r.registration) running.registration = r.registration;
          return !!running.registration;
        },
      },
      chatPages: () => [...chats].map((c) => c.conversation && c.conversation.id).filter(Boolean),
      /* The rows a new conversation's page lists under Recent sessions, leaving out conversation `except`. */
      recentSessions: (except) => recentConversations(String(except || '')),
      /* The conversation each chat tab of the window names, as the window takes it (agenttower-source sessionOfUri). */
      tabConversations: () => vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => ap.isChatTab(t)).map((t) => ap.sessionOfUri(t.input.uri)),
      /* Draws the tab of conversation `id` as `engine`'s ('claude' or 'codex'; '' for its own) from its next change of look. */
      drawTabAs: (id, engine) => { if (engine === 'claude' || engine === 'codex') tabsDrawnAs.set(String(id), engine); else tabsDrawnAs.delete(String(id)); return true; },
      /* Gives the chat page of conversation `id` an event as its engine would send it, such as a plan request, which
         the fake backend does not make: whether a page took it. `id` may be a tab's own, of a page handed over to
         another conversation (agenttower-source.js heirs). */
      dispatchTo: (id, ev) => {
        const to = ap.heirs.get(id) || id;
        const c = [...chats].find((x) => !x.disposed && x.conversation && x.conversation.id === to);
        if (c && ev && typeof ev.type === 'string') c.dispatch(ev);
        return !!c;
      },
      /* Posts `message` to the chat page of conversation `id` the way the host posts its own updates, such as a new
         list of conversations or a plan summary (chat-panel.js post()). Returns whether a page took it. */
      postTo: (id, message) => {
        const to = ap.heirs.get(id) || id;
        const c = [...chats].find((x) => !x.disposed && x.conversation && x.conversation.id === to);
        if (c && message && typeof message.type === 'string') c.post(message);
        return !!c;
      },
      /* Lets go in this window of the conversation behind the chat page of `id` while the page stays, as a page left
         with a conversation this window closed: whether there was such a page. */
      dropConversationOf: (id) => {
        const to = ap.heirs.get(id) || id;
        const c = [...chats].find((x) => !x.disposed && x.conversation && x.conversation.id === to);
        if (c && typeof c.conversation.dispose === 'function') c.conversation.dispose();
        return !!c;
      },
      sidebar: () => ({ current: sidebar.current(), viewId: sidebar.viewId, standby: sidebar.standbyOne(), ahead: sidebar.aheadOne() !== null }),
      /* A new conversation in the chat sidebar whatever the sidebar shows, as New Conversation in the Sidebar made one
         before it kept the sidebar's own page for a new conversation (newConversationId `keepsOwn`): its id, or ''.
         For the window steps that need a conversation of their own there. */
      newInSidebar: () => newConversationId({ where: 'sidebar', waits: true, user: true }),
      /* The draft the window's record of drafts holds for conversation `id` (src/host/kept-drafts.js). */
      keptDraft: (id) => draftRecord.get(String(id || '')),
      /* Each chat page's builds for a missing script, and in `views` those for a view it asked for and did not take
         (src/ui/page-rebuild.js). */
      pageBuilds: () => [...chats].map((c) => ({ id: (c.conversation && c.conversation.id) || '', ...c.rebuilds(), views: c.viewBuilds() })),
      /* The HTML last given to the chat page of conversation `id`, which the page starts from, or ''. */
      pageHtml: (id) => { const c = [...chats].find((x) => !x.disposed && x.conversation && x.conversation.id === id); return c && c.panel ? String(c.panel.webview.html || '') : ''; },
      /* How many chat pages this extension host built for conversation `id` since it started. */
      pagesMade: (id) => pagesMade.get(String(id || '')) || 0,
      /* Tells the session list's source that what it reads changed, as a DB change or another window would. */
      sessionsChanged: () => { sessionSource.changed(); return true; },
      /* Asks to move Claude Code's and Codex's open conversation tabs here now, asked before or not (src/host/official-tabs.js). */
      moveOfficialTabs: () => offerOfficialTabs(true),
      /* What this workspace's state says of the offer: asked, and the replaced extensions seen at a start since. */
      officialTabsState: () => ({ asked: context.workspaceState.get(officialTabs.ASKED) === true, oldSeen: context.workspaceState.get(officialTabs.OLD_SEEN) === true,
        pending: officialTabs.pendingOf(context.workspaceState).map((p) => p.session),
        marked: context.workspaceState.get(officialTabs.MARK) === officialTabs.BUILD_MARK }),
      /* The keys this extension keeps in VS Code's global and workspace state, for the window tests' check of where each is kept. */
      storeKeys: () => ({ global: context.globalState.keys(), workspace: context.workspaceState.keys() }),
      /* The messages Up goes through on a new page of `kind` here, and the write of those typed since the last one that
         the window makes as it closes, which gives the number of writes so far (src/host/prompt-recall.js): for a window
         step that looks for what another window typed without waiting for its next write. */
      prompts: (kind, folder) => recall.list(String(kind || ''), folder),
      flushPrompts: () => recall.flush().then(() => recall.writes()),
      /* Whether Keep manual approvals has been chosen for every Codex conversation (src/host/codex-composer.js
         NUDGE_OFF_KEY). A boolean `on` sets it first, so that a window step can turn it on and put the old value back
         when it is done. */
      keepManualApprovals: async (on) => {
        if (typeof on === 'boolean') await context.globalState.update(NUDGE_OFF_KEY, on ? true : undefined);
        return context.globalState.get(NUDGE_OFF_KEY, false) === true;
      },
      /* The bookmarks this machine keeps for conversation `id` (src/host/bookmark-store.js), null when none were ever kept. */
      keptBookmarks: (id) => bookmarkStore.get(id),
      retitleTabs: (on) => {
        retitling = on !== false;
        if (retitling) for (const t of vscode.window.tabGroups.all.flatMap((g) => g.tabs)) if (ap.isChatTab(t) && t.isActive) retitleSoon(ap.sessionOfUri(t.input.uri));
        return retitling;
      },
      autoEdit: (id) => autoEdit.get(id), rescanDetached: () => { scanner.drop(); for (const c of chats) c.lookForDetached(0); return chats.size; },
      canForkBefore: () => backend.canForkBefore(), restartOpenCode: () => backend.restart(plan.launch(settings.options())).then(() => true),
      loginLaunch: async () => loginLaunch({ found: await backend.detect(), env: plan.launch(settings.options()).env, authMethods: (backend.info() || {}).authMethods }) };
  }
  return undefined;
}

/* Without the conversation host, running OpenCode and Codex turns are stopped: their program goes with the window, so a
   turn would end half done or wait for an answer nobody can give. VS Code waits for the promise, so OpenCode's process
   is gone with the window. A Claude Code turn is not stopped: closing the conversation ends the claude program's input,
   and the program finishes the turn it is in before it exits (src/engines/claude/conversation.js dispose()). One in
   which a permission prompt or an MCP server's form waits is ended, as Claude Code's own panel ends its programs as the
   window goes, and so is a program whose background subagent waits for a permission prompt, and, within two seconds,
   one that runs no turn but has work going, such as a subagent in the background. */
function deactivate() {
  if (!running) return undefined;
  const { manager, backend, registration, recall, idleTurns } = running;
  running = null;
  /* The OpenCode pages' picks still waiting out their moment (src/host/recent-models.js PICK_QUIET_MS), before their
     conversations are let go below: as a window reloads or closes, VS Code calls this without closing its pages first,
     and by then takes no more writes to the global state, so they also go to a file for the next window. */
  const picks = settleRecentPicks({ closing: closingWrites.fileOf('opencode-picks') }).catch(() => {});
  /* The messages typed since the last write of the global state (src/host/prompt-recall.js), to a file for the next
     window too, for the same reason. */
  const kept = recall ? recall.flush({ closing: closingWrites.fileOf('prompts') }).catch(() => {}) : Promise.resolve();
  /* Before the turns stop below: a stop that the window's closing makes is not the user's, and pauses no wake-up. */
  try { if (idleTurns) idleTurns.dispose(); } catch (_) { /* the window is going anyway */ }
  /* In the conversation host they go on, and the next window shows them again. */
  const abort = backend.usesHost ? false : (id) => { try { return backend.engineOf(id) !== 'claude'; } catch (_) { return true; } };
  try { manager.disposeAll({ abort }); } catch (_) { /* the window is going anyway */ }
  try { if (registration) registration.dispose(); } catch (_) { /* Agent Tower is going too */ }
  return Promise.all([picks, kept, backend.dispose()]).then(() => undefined);
}

module.exports = { activate, deactivate };
