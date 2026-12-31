// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of what a Claude Code page adds as Claude Code's own panel has it (media/claude-extras.js), from the
 * fields, calls and events the Claude Code engine gives a conversation (src/engines/claude/extras.js):
 *
 *   - the session's changes: the totals go to the page ('claudeChanges') when the page loads and on each
 *     `sessionChanges` event; its +N −M button ('claudeReview') opens them in a multi-file diff, the files as they were
 *     before the conversation first changed them on the left and as they are now on the right, titled
 *     "Changes: <title>". Its title bar's Show Latest Changes (the refreshSessionChanges command) counts them again, and
 *     Review Session Changes opens them for the conversation in front;
 *   - the prompt cache's record ('claudeCache'), from which the page tells how long the cache stays warm;
 *   - that a variable turns prompt caching off for the conversation's program ('claudeCachingOff' { tag, text, closed }, the
 *     engine's promptCachingOff event and field; tag '' once it no longer holds), for the warning over the message box,
 *     with `closed` the tags whose warning Don't show again closed on this computer (claude-notice-kept.js), which the
 *     page's close of one keeps ('claudeCachingOffClosed' { tag });
 *   - when the program's sign-in expires ('claudeSignInExpiry' { at, signIn, promptOff }), with how it signs in and
 *     whether the prompt to sign in is turned off, for the warning over the message box in its last 3 days, whose Sign
 *     in again ('claudeSignInAgain') shows the sign-in page as Switch account does. `at` is the later of the
 *     loginExpiresAt of `claude auth status --json` (the engine's signInStatus(), read as the page opens, which the
 *     engine keeps for the window, and read again once a sign-in from the page ends or the account the engine names
 *     changes) and a result's credential_expires_at (the engine's signInExpiry event and signInExpiresAt field), as
 *     Claude Code's panel takes it; `signIn` is 'claudeAi' where that command says claude.ai;
 *   - a new program for the conversation, once the page is up ('claudeProgram', when the engine's programRun() has
 *     changed), on which the page forgets what the program before needed to take plugin changes up;
 *   - the slash commands Claude Code's panel runs itself (COMMANDS), by their names and its aliases:
 *     the Hooks, Permission rules, Status, Sandbox, Memory, Plugins, Output styles and Tags dialogs and the Slash
 *     commands dialog with the skills first: /hooks, /permissions (/allowed-tools), /status, /sandbox, /skills,
 *     /memory, /plugin (/plugins, /marketplace),
 *     /output-style and /tags open them, /instructions the Memory dialog at its Instructions page, /rewind (/checkpoint,
 *     /undo) the page's list of your messages to go back to before one of (Rewind to before…), /tasks (/bashes) the
 *     page's map of the session's background work, /model and /effort its model menu (at the effort with page
 *     'effort') and /context its box of what fills the context window, which need nothing from here
 *     ('claudeOpenDialog' { kind, page }), and the page asks for what fills the dialogs ('claudeDialog' { kind, seq }),
 *     which comes back under the same seq. The plugins come in two answers: the installed ones and the marketplaces
 *     first, then the marketplaces' other plugins, which take Claude Code a while to list. /model, /effort,
 *     /output-style and /context stand in for the program's only typed alone, /output-style offered whether or not the
 *     program lists an /output-style, /tags only while the program lists it;
 *     /plugin install <plugin>@<marketplace> and /plugin install <plugin> --marketplace <source> (and with /plugins or
 *     /marketplace, `install` or `i`) open the Plugins dialog at that plugin's install step ('claudeOpenDialog'
 *     { kind: 'plugins', install: { pluginName, marketplaceName?, marketplaceSource? } }), /plugin install <plugin> at the
 *     plugin's name in the search, and /plugin with other words goes to the program, as Claude Code's panel reads them
 *     (pluginInstallOf());
 *     /sandbox exclude <pattern> adds the pattern to the sandbox's excluded commands, and /plan [open|<description>]
 *     turns plan mode on, sends the description or shows the plan (the program runs neither in a chat page);
 *   - the dialogs' changes ('claudeOp' { seq, kind, ... }, answered with 'claudeOpDone' { seq, kind, ok, data, error }):
 *     a plugin installed for a scope, uninstalled with or without its data, turned on or off, listed with the size of one
 *     plugin's data, a marketplace added, removed or refreshed, the programs told to load their plugins again, and this
 *     conversation's program restarted (the engine's installPlugin, uninstallPlugin, setPluginEnabled, listPlugins,
 *     addMarketplace, removeMarketplace, refreshMarketplace, reloadPlugins and the conversation's restartProgram); a
 *     plugin updated or its options read and saved (updatePlugin, pluginOptions, savePluginOptions); the session's spend
 *     tags looked up and set (spendTags, setSpendTags); an output style picked (setOutputStyle) or saved as a file of
 *     its own, which the program then reads again (reloadOutputStyles); a
 *     sandbox setting (setSandboxSetting) and a skill's state (setSkillState); a hook added, changed or removed (editHook), a permission
 *     rule added or removed (addPermissionRules, removePermissionRule), a memory switch (setMemorySetting), a memory read,
 *     written or deleted (readMemoryFile, writeMemoryFile, deleteMemoryFile), a memory or a CLAUDE.md shown in the
 *     editor (memoryFileToOpen) and a memory folder in the file manager (memoryFolderToOpen), and the settings file a
 *     hook edit's refusal names opened; and this conversation's MCP servers read again (mcpStatus), which the dialog
 *     does while a plugin's server is connecting, and one added with `claude mcp add` (mcpAdd { name, scope, config },
 *     src/host/claude-mcp-add.js), which the MCP servers dialog offers ({ mcpAdd: true } in the dialog's data, or
 *     beside its error when its servers could not be read). After a CLAUDE.md is opened, the notice that the session
 *     reads it when it starts offers Restart Claude, which saves the memory files opened from the dialog first. The
 *     plugin calls name the conversation, whose program's MCP statuses the lists they read come with. `data` is what
 *     the call read back; `error` is { message, code, failure, detail, result } as the engine gave it;
 *   - what Show MCP Servers writes for a Claude Code conversation (mcpText): its program's MCP servers, worded as the
 *     Status dialog words them;
 *   - auto mode: the engine's autoMode() ('claudeAuto'), sent again whenever it changes, with `closed`, the auto mode
 *     lines the user closed on this computer (claude-mode-line-kept.js), which the page's close of one keeps
 *     ('claudeAutoNoticeClosed' { kind }). Until the page is up, the events that may change it do not check whether
 *     autoMode() changed: a long conversation's replay gives thousands of them before its page has loaded, and each
 *     check reads the conversation's options, which read the window's Claude Code settings. The page's answer to the
 *     offer ('claudeAutoAnswer') and to a Continue / Stop card ('claudeRespondDialog', a closable card closed with no
 *     choice, an MCP form's accept with its `content`). Each page that loads tells the engine that pages draw those
 *     cards and the cards of held messages (setUserDialogs, showHeldMessages), so that the programs started after it
 *     put them to the user;
 *   - Report a problem: /feedback (/bug), offered but where a turn said the organization refuses feedback, opens the
 *     page's feedback box with the words typed after it (while the program refuses reports, or says nothing of them,
 *     it says so in a notification instead) ('claudeOpenDialog' { kind: 'feedback', report, feedback }, `feedback` the box's words and
 *     button, which 'claudeDialog' { kind: 'feedback' } reads too); the box's 'claudeOp' feedbackSubmit { text } sends
 *     the report, and how it went is said in a notification as the panel says it, a report saved on this machine with
 *     Show folder, which feedbackShow { bundlePath } does too;
 *   - the messages from other sessions the program holds for review: each `heldMessage` event ('claudeHeld' { held }),
 *     the open ones when the page loads ('claudeHeldMessages' { cards }), "always deliver" as it is and as it changes
 *     ('claudeAlwaysDeliver' { scope, paused }, scope '' once it is off), and the page's answers: 'claudeAnswerHeld'
 *     { seq, holdId, choice, confirmed? } and 'claudeStopAlwaysDeliver' { seq }, answered with 'claudeAnswerHeldDone' and
 *     'claudeStopAlwaysDeliverDone' { seq, ok, data, error }; "Switch to bypass permissions?" answered with
 *     'claudeBypassSwitch' { seq, answer } ('claudeBypassSwitchDone'), an answer that switches back to Bypass
 *     permissions only once its warning is confirmed (claude-bypass-ask.js), Stay otherwise; and the MCP servers
 *     dialog's 'claudeOp' mcpToggle { name, enabled } and mcpReconnect { name }, which the Status dialog offers
 *     ({ mcpActions: true } with its data).
 *     The MCP servers dialog ('claudeDialog' { kind: 'status', page: 'mcp' }) reads the servers alone (the
 *     conversation's mcpServers(), which starts the program as the panel's dialog does), with what it can do to them
 *     ({ mcpPage, mcpActions, mcpAuth, mcpRemove, mcpAdd }), and reads them again with 'claudeOp' mcpServers; its
 *     detail page signs a server in (mcpAuth { name }, which opens the sign-in page in the browser and says whether
 *     the browser may not reach this machine's localhost, so that the dialog offers to paste the address it was sent
 *     to), takes that address (mcpCallback { name, url }), signs out (mcpClearAuth { name }) and removes a server from
 *     a scope (mcpRemove { name, scope }).
 *     An "always" answer the page sends without `confirmed` is confirmed here first, with VS Code's modal for each
 *     confirmation the engine gives, as Claude Code's panel asks them; one declined answers { result: 'went-back' }.
 *     Open user settings file ('claudeOpenUserSettings') opens Claude Code's user settings, made as {} when it is not
 *     there, as the panel makes it;
 *   - Account and usage: /usage opens the page's dialog, which 'claudeDialog' { kind: 'usage' } fills with the figures
 *     the engine keeps for this conversation (its accountInfo()'s `details`), once its program has given them again
 *     (the engine's refreshUsage()), as Claude Code's dialog asks for them each time it opens, and until then with
 *     those it kept before (state 'loading'), whose account the dialog shows meanwhile;
 *   - Open Claude in Terminal: /terminal starts a new claude, with no arguments, in a terminal of the panel, in this
 *     conversation's folder and channel (src/host/claude-terminal.js), as Claude Code's panel runs it;
 *   - the command menu's Switch account (/login) and Sign out (/logout), offered while the program signs in to an
 *     Anthropic account (src/host/claude-account.js accountActionsOffered), the page given its commands again when
 *     that changes (onCommands): Switch account shows the sign-in page, as Claude Code's panel shows its own, and signs
 *     in on this conversation's channel, and Sign out runs Log Out of Claude Code for its channel and folder. Where
 *     neither is offered, /login and /logout typed in full say "/<name> isn't available in this environment." in the
 *     page's note, as the panel says it, and go nowhere else (`unlisted` page commands, which the menu leaves out);
 *   - the sign-in page over the conversation while Claude Code finds no sign-in, or after a turn it ended for want of
 *     one ('claudeSignIn' { needed, failed, forced }, `forced` the way in a forceLoginMethod of the managed settings
 *     leaves, the engine's accountInfo() forcedLogin), never while the variables say the sign-in is left to something else
 *     (claude-account.js signInSkipped); its Claude.ai subscription ('claudeSignIn') runs Sign In to an Agent in a
 *     terminal, and its Anthropic Console ('claudeSignIn' { method: 'console' }) asks that command for Console's
 *     sign-in; the page hears 'claudeSignInState' { state: 'pending' } while that terminal runs and { state: 'idle' } once
 *     none opened or the account was read again after it, and its Cancel ('claudeSignInClose') puts it away until a turn
 *     fails for want of a sign-in again;
 *   - Export session (media/claude-export.js): /export, which the page's command menu runs for its Export session, gives
 *     the page the whole conversation as the program's own export writes it, as Claude Code's panel asks its program
 *     for it, else as written here from every turn (exportWhole; 'claudeExportOpen' { name, text, filename, partial },
 *     `name` the words typed after /export); its Copy to clipboard ('claudeExportCopy' { seq, text }) and Save to file
 *     ('claudeExportSave' { seq, text, filename, typed }) are answered with 'claudeExportDone' { seq, op, ok, error }.
 *     Save to file opens the text in a new untitled editor named after the file, then VS Code's Save As, as Claude
 *     Code's panel does; for /export <name> (`typed`) a line in the conversation says how that went.
 */
const childProcess = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const url = require('url');
const noticeTime = require('../../../src/notice-time');
const { writeAtomic } = require('../../../src/files');
const { openPlan: openPlanText } = require('./codex-timeline');
const { loginPromptOff, loginPromptAffected, launchAffected } = require('./claude-settings');
const { askBypass } = require('./claude-bypass-ask');
const page = require('../../media/claude-extras');

const CHANGES_SCHEME = 'agenttowerchat-changes';
const CHANGES_LIST_SCHEME = 'agenttowerchat-changes-list';
/* The changes tabs the refreshSessionChanges command shows on, by their multi-diff source, and those of them whose
   conversation changed files since they opened, on which it is enabled. */
const CHANGES_TABS_KEY = 'agentTower.chat.changesTabs';
const OLD_TABS_KEY = 'agentTower.chat.oldChangesTabs';
/* The dialog kinds the pages draw: auto mode's Continue / Stop, Session paused and an MCP server's form or link. */
const DIALOG_KINDS = Object.freeze(['auto_mode_server_fallback', 'refusal_fallback_prompt', 'mcp_form']);
/* The characters of a conversation's title in its changes tab's title. */
const TITLE_MAX = 24;
/* The most text one multi-file diff holds; the files past it are named as not compared. */
const DIFF_BUDGET = 32 * 1024 * 1024;
/* How many opened sets of changes keep their texts; an older tab says it is out of date. */
const KEEP_SETS = 4;
const SKIPPED = Object.freeze({ tooLarge: ' because it’s too large', binary: ' because it isn’t text', unknown: ' because its earlier version wasn’t kept' });
/*
 * The slash commands Claude Code's panel runs itself, the dialogs' in the order of the Customize part of its command
 * menu, with its words. `kind` is what the page opens ('claudeOpenDialog'), `page` the page of the dialog a command opens
 * at (Instructions is the Memory dialog's second), `call` the conversation's call a command needs, `aliases` the other
 * names the panel takes it by, and `program` the program's command it stands in for, offered only while the program
 * lists one of that name. A `bare` command stands in for the program's only without words: typed with words it goes to
 * the program, as the panel sends /model <name> and /effort <level>. `words` marks the ones that take what is typed after
 * them, when the page hands it over (createClaudeExtras' passesWords). A `rowHiddenBy` command is given `slashOnly`
 * while the conversation's field of that name says `productDisabled: true`. That is /feedback: the page lists it as
 * Report a problem and as /feedback, and as /feedback alone once a turn said the organization refuses feedback, as
 * Claude Code's panel then takes Report a problem out of its menu and keeps /feedback and /bug, which say so when
 * picked (feedback.js offNotice).
 * An `engineCall` one only while the engine has that call: /usage, whose dialog reads the engine's accountInfo(). An
 * `account` one only while Claude Code's panel would list it, by how the engine says the program signs in
 * (claude-account.js accountActionsOffered): /login (Switch account) and /logout (Sign out); otherwise it is given
 * `unlisted`, for its name typed in full.
 */
const COMMANDS = Object.freeze([
  { name: 'hooks', kind: 'hooks', call: 'hooksInfo', description: 'View and edit hooks', icon: 'symbol-event' },
  { name: 'permissions', aliases: ['allowed-tools'], kind: 'permissions', call: 'permissionRulesInfo', description: 'View and edit permission rules', icon: 'law' },
  { name: 'status', kind: 'status', call: 'statusInfo', description: 'Show version, account, model, MCP servers, and setup warnings', icon: 'pulse' },
  { name: 'sandbox', kind: 'sandbox', call: 'sandboxInfo', words: true, description: "Show the sandbox's mode, exclusions and restrictions", icon: 'shield' },
  { name: 'skills', kind: 'skills', call: 'skillsInfo', description: 'List available skills', icon: 'library' },
  { name: 'memory', kind: 'memory', call: 'memoryInfo', description: 'View and manage what Claude remembers about this project', icon: 'book' },
  { name: 'instructions', kind: 'memory', call: 'memoryInfo', page: 'instructions', description: 'Edit CLAUDE.md files', icon: 'note' },
  { name: 'plugin', aliases: ['plugins', 'marketplace'], kind: 'plugins', call: '', words: true, description: 'List installed plugins and marketplaces', icon: 'extensions' },
  { name: 'rewind', aliases: ['checkpoint', 'undo'], kind: 'rewind', call: '', description: 'Go back to before one of your messages', icon: 'discard' },
  /* Offered even when the program lists no /output-style: Claude Code's panel always offers Output styles. */
  { name: 'output-style', kind: 'outputStyle', call: 'outputStyles', bare: true, description: 'Change response formatting style', icon: 'symbol-color' },
  { name: 'tags', kind: 'tags', call: 'spendTags', program: 'tags', description: 'Choose a tag for this session', icon: 'tag' },
  { name: 'tasks', aliases: ['bashes'], kind: 'tasks', call: '', description: "View and manage this session's background work", icon: 'pulse' },
  { name: 'plan', kind: 'plan', call: 'setOption', words: true, description: 'Turn on plan mode or view the plan', icon: 'checklist' },
  { name: 'model', kind: 'model', call: '', program: 'model', bare: true, description: 'Set the AI model for Claude Code', icon: 'sparkle' },
  { name: 'effort', kind: 'model', page: 'effort', call: '', program: 'effort', bare: true, description: "Set the model's effort level", icon: 'dashboard' },
  { name: 'context', kind: 'context', call: '', program: 'context', bare: true, description: 'Show current context usage', icon: 'pie-chart' },
  { name: 'usage', kind: 'usage', call: '', engineCall: 'accountInfo', bare: true, description: 'View account info and usage', icon: 'graph' },
  { name: 'feedback', kind: 'feedback', call: 'submitFeedback', rowHiddenBy: 'feedback', words: true, description: 'Send feedback to Anthropic or report a bug', icon: 'feedback' },
  /* /bug gets a row of its own that opens the same box, listed only once words are typed (`filterOnly`), as on the
     panel. */
  { name: 'bug', kind: 'feedback', call: 'submitFeedback', words: true, filterOnly: true, description: 'Send feedback to Anthropic or report a bug', icon: 'feedback' },
  { name: 'terminal', kind: 'terminal', call: '', description: 'Open a new Claude instance in the Terminal', icon: 'terminal' },
  { name: 'login', kind: 'login', call: '', account: true, bare: true, description: 'Sign in to Claude with another account', icon: 'account' },
  { name: 'logout', kind: 'logout', call: '', account: true, bare: true, description: 'Sign out of Claude on this computer', icon: 'sign-out' },
]);
/* The words after /plugin that ask to install a plugin, as Claude Code's panel reads them: `install` or `i`, the
   plugin's name (an npm-like @scope/name, or a name without a slash, a backslash or an @ that does not start with -),
   then its marketplace's name after an @, or --marketplace and the marketplace's source. */
const PLUGIN_INSTALL = /^(?:install|i)\s+(@[^\s@]+|[^\s@/\\-][^\s@/\\]*)(?:@([^\s@]+)|\s+--marketplace(?:=|\s+)([^\s-]\S*))?$/i;
/* The install that `words` ask for: { pluginName, marketplaceName?, marketplaceSource? }, or null for other words. */
function pluginInstallOf(words) {
  const m = PLUGIN_INSTALL.exec(String(words || '').trim());
  if (!m) return null;
  return { pluginName: m[1], ...(m[2] !== undefined ? { marketplaceName: m[2] } : {}), ...(m[3] !== undefined ? { marketplaceSource: m[3] } : {}) };
}
/* The dialogs whose data the page asks for ('claudeDialog'). */
const FILLED = Object.freeze(['status', 'sandbox', 'skills', 'plugins', 'hooks', 'permissions', 'memory', 'tags', 'outputStyle', 'feedback', 'usage']);
/* The command that signs in to Claude Code in a terminal (src/host/sign-in.js), which the conversation's sign-in page
   runs. */
const SIGN_IN = 'agentTower.chat.signIn';
/* The command that starts a new claude in a terminal (src/host/claude-terminal.js), which /terminal runs. */
const TERMINAL = require('./claude-terminal').COMMAND;
/* Log Out of Claude Code (src/host/claude-account.js), which Sign out runs, when the menu lists the account's rows, and
   when the variables leave signing in to something else. */
const { COMMANDS: ACCOUNT_COMMANDS, accountActionsOffered, signInSkipped } = require('./claude-account');
const { officialEnv, SECTION: OFFICIAL_ENV_SECTION, KEY: OFFICIAL_ENV_KEY } = require('./official-env');
/* The auto mode lines closed on this computer. */
const modeLineKept = require('./claude-mode-line-kept');
/* The usage warnings closed on this computer, for each account. */
const limitKept = require('./claude-limit-kept');
/* The warnings closed for good on this computer: that prompt caching is off. */
const noticeKept = require('./claude-notice-kept');
/* What Claude Code's panel says of /login or /logout typed where it offers neither, after the command's name. */
const UNAVAILABLE = "isn't available in this environment.";
/* The ways of signing in the sign-in page asks that command for by name: Anthropic Console's, which is not the default. */
const SIGN_IN_METHODS = Object.freeze(['console']);
/* The most text an export brings from the page, the name it is opened under when the page gives none, and what /export
   <name> says once it is open, as Claude Code's panel says it. */
const EXPORT_MAX = 64 * 1024 * 1024;
const EXPORT_NAME = 'conversation.txt';
const EXPORT_OPENED = 'Export opened in the editor. Choose where to save it.';
const MAX_ERROR = 2000;
/* The longest report the page's feedback box sends, and the button of the notice that a report was saved here. */
const FEEDBACK_MAX = 100000;
const SHOW_FOLDER = 'Show folder';
/* How long the file manager of a remote window's machine may take to be asked to show a folder. */
const FILE_MANAGER_MS = 10000;

/* The texts of the changes tabs open now, by their documents' uri; the sets in the order they were opened. */
const docs = new Map();
const sets = [];
let registered = null;
let users = 0;
const instances = new Set();
/* Sign-ins through a cloud provider. Their usage limits are not a Claude plan's, so no usage banner shows for them. */
const CLOUD_SIGN_INS = new Set(['bedrock', 'vertex', 'foundry']);
/* What Claude Code's panel says when the Account and usage dialog's Fix did not send all its messages. */
const FIX_UNSENT = 'The usage fix wasn\u2019t fully sent. Open usage and try again.';
/* The engine's Account & usage, for the most messages a fix sends and the longest (fixOf). */
const engineAccount = () => require('../../../src/engines/claude/account');
/* The notifications already shown, keyed by the program message each came from, so that a conversation open in two
   pages shows each one once. */
const notified = new Set();
const NOTIFIED_KEPT = 200;
/* What Claude Code's panel shows in a notification for the program (conversation.js `notify` { level, text, id }):
   VS Code's error or warning notification, once for each message. */
function notify(vscode, ev) {
  const text = ev && typeof ev.text === 'string' ? ev.text.trim().slice(0, 2000) : '';
  if (!text) return;
  const key = String(ev.id || text);
  if (notified.has(key)) return;
  notified.add(key);
  if (notified.size > NOTIFIED_KEPT) notified.delete(notified.values().next().value);
  const w = vscode && vscode.window;
  const show = !w ? null : ev.level === 'warning' ? w.showWarningMessage : ev.level === 'error' ? w.showErrorMessage : w.showInformationMessage;
  if (typeof show !== 'function') return;
  try { Promise.resolve(show.call(w, text)).catch(() => {}); } catch (_) { /* not shown */ }
}

function acquire(vscode) {
  if (!registered) {
    registered = vscode.workspace.registerTextDocumentContentProvider(CHANGES_SCHEME, {
      provideTextDocumentContent: (uri) => {
        const key = uri.toString();
        return docs.has(key) ? docs.get(key) : 'This tab is out of date. Close it and review the changes again.';
      },
    });
  }
  users++;
}
function release() {
  if (--users > 0 || !registered) return;
  registered.dispose();
  registered = null;
  docs.clear();
  sets.length = 0;
}
function publishTabs(vscode) {
  Promise.resolve(vscode.commands.executeCommand('setContext', CHANGES_TABS_KEY, sets.map((s) => s.source))).catch(() => {});
  Promise.resolve(vscode.commands.executeCommand('setContext', OLD_TABS_KEY, sets.filter((s) => s.stale).map((s) => s.source))).catch(() => {});
}
/* "Changes: <title>", the title cut at TITLE_MAX characters, as Claude Code's panel names the tab. */
function changesTitle(title) {
  const chars = [...String(title || '').replace(/\s+/g, ' ').trim()];
  return chars.length ? `Changes: ${chars.slice(0, TITLE_MAX).join('')}${chars.length > TITLE_MAX ? '…' : ''}` : 'Session changes';
}
/* The information line for the files that could not be compared: "Couldn’t compare a.png because it isn’t text." */
function skippedLine(skipped) {
  if (!skipped.length) return '';
  const [first, ...rest] = skipped;
  const more = rest.length ? ` and ${rest.length} more file${rest.length === 1 ? '' : 's'}` : '';
  const why = !rest.length ? SKIPPED[first.state] || '' : '';
  return `Couldn’t compare ${path.basename(first.path)}${more}${why}.`;
}
const messageOf = (e) => String((e && e.message) || e || 'unknown').slice(0, MAX_ERROR);
/* The most of an error's `result` that goes to the page, as JSON. */
const RESULT_MAX = 20000;
/* The most of the engine's Account and usage details that goes to the page, as JSON: more than the engine makes at
   most (src/engines/claude/account.js detailsOf, with each list of behaviorsOf as long as it keeps), so that the dialog
   is not left empty for an account that uses many skills or a fix with long messages. */
const USAGE_MAX = 300000;
/* A plain object's JSON copy at most `max` long, or undefined. */
const plainOf = (v, max) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  try { const s = JSON.stringify(v); return s.length <= max ? JSON.parse(s) : undefined; } catch (_) { return undefined; }
};
/* An error as the page gets it: its message, its code, a plugin write's `failure`, a settings edit's `detail` (the
   program's own words) and `result` (a hook edit's refusal, naming the settings file), and a plugin options save's
   `refused` ({ option, message }: which option the program refused, and why). */
const errorFor = (e) => {
  const failure = plainOf(e && e.failure, RESULT_MAX);
  const result = plainOf(e && e.result, RESULT_MAX);
  const refused = plainOf(e && e.refused, MAX_ERROR);
  return { message: messageOf(e), code: typeof (e && e.code) === 'string' ? e.code : '',
    ...(failure ? { failure } : {}), ...(typeof (e && e.detail) === 'string' && e.detail ? { detail: e.detail.slice(0, MAX_ERROR) } : {}), ...(result ? { result } : {}),
    ...(refused ? { refused } : {}) };
};
/* The files a hook edit's refusal may open: a settings file of Claude Code's. */
const SETTINGS_FILE = /^settings(\.local)?\.json$/;
/* How long a rule or a memory may be, as the engine takes them. */
const RULE_MAX = 10000;
const MEMORY_MAX = 1024 * 1024;
const SCOPE_NAMES = Object.freeze(['user', 'project', 'local']);
/* An update may name the scope of a plugin the organization installs too. */
const UPDATE_SCOPES = Object.freeze([...SCOPE_NAMES, 'managed']);
const str = (v, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
/* Claude Code's user settings file for channel `name` of the settings: settings.json in its CLAUDE_CONFIG_DIR, else in
   the window's, else in ~/.claude. */
function userSettingsFile(vscode, name, env = process.env) {
  const { normalizeChannels, pick } = require('../../../src/engines/channels');
  let given;
  try { given = vscode.workspace.getConfiguration(require('../brand').prefix).get('claude.channels'); } catch (_) { given = undefined; }
  const ch = pick(normalizeChannels(given, 'Claude Code').channels, name);
  const dir = (ch && ch.env && ch.env.CLAUDE_CONFIG_DIR) || env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(dir, 'settings.json');
}
/* How Claude Code's panel says a sandbox edit was made but not confirmed, by the reason the engine gives
   (program-dialogs.js runEdit). */
const UNCONFIRMED = Object.freeze({
  output: (what) => `Claude Code's reply was too large to confirm ${what}`,
  timeout: (what) => `Claude Code took too long to confirm ${what}`,
  unexpected: (what) => `Claude Code stopped unexpectedly before it could confirm ${what}`,
});
/* What Claude Code's panel says when a project's output styles folder leads elsewhere. */
const STYLE_LINKED = "This project's output styles folder is a link to another location. Save at the User level instead.";
/* Why `name` cannot name an output style's file, as the panel judges it: 'empty', 'characters', or '' when it can. */
function styleNameProblem(name) {
  const n = String(name || '').trim();
  if (!n) return 'empty';
  if (/[\\/:*?"<>|]/.test(n) || /[\u0000-\u001f\u007f]/.test(n) || n.startsWith('.') || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(n) || n.includes('---')) return 'characters';
  return '';
}
/* A value of the style file's front matter: as it is when YAML reads it so, else quoted. */
const yamlText = (v) => (/^[A-Za-z][A-Za-z0-9 ,.!?'()-]*[A-Za-z0-9.!?')]$/.test(v) && !/^(true|false|yes|no|on|off|null)$/i.test(v) ? v : JSON.stringify(v));
/* An output style's file, as the panel writes one: its front matter, then its instructions. */
function styleFile(d) {
  const head = [`name: ${yamlText(String(d.name).trim())}`];
  const description = String(d.description || '').trim();
  if (description) head.push(`description: ${yamlText(description)}`);
  if (d.keepCodingInstructions === true) head.push('keep-coding-instructions: true');
  return `---\n${head.join('\n')}\n---\n\n${String(d.instructions || '').trim()}\n`;
}

/* The command that has the file manager of this machine, on `platform`, show path `p`, as Claude Code's panel asks it
   in a remote window; null for a path Explorer cannot be given. */
function fileManagerCommand(platform, p) {
  if (platform === 'darwin') return { command: 'open', args: ['-R', '--', p] };
  if (platform === 'win32') return /[,=]/.test(p) ? null : { command: path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe'), args: [`/select,${p}`] };
  return { command: 'dbus-send', args: ['--session', '--print-reply', '--dest=org.freedesktop.FileManager1', '--type=method_call', '/org/freedesktop/FileManager1',
    'org.freedesktop.FileManager1.ShowItems', `array:string:${url.pathToFileURL(p).href.replace(/,/g, '%2C')}`, 'string:'] };
}
/*
 * Shows `folder` in a file manager as Claude Code's panel shows a saved report's: in a local window VS Code reveals it in
 * the operating system's; in a remote one, where the folder is on the machine the extension runs on, that machine's file
 * manager is asked, which a machine with no desktop does not have. Rejects with the panel's words when it cannot.
 */
async function showFolder(vscode, folder, { execFile = childProcess.execFile, platform = process.platform } = {}) {
  const fail = () => new Error(`Couldn’t show ${folder} in a file manager on this machine.`);
  if (!(vscode.env && vscode.env.remoteName)) {
    try { await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(folder)); } catch (_) { throw fail(); }
    return;
  }
  const c = fileManagerCommand(platform, folder);
  if (!c) throw fail();
  /* Explorer exits with a code of its own even when it shows the folder. */
  await new Promise((resolve, reject) => {
    try {
      execFile(c.command, c.args, { cwd: os.tmpdir(), windowsHide: false, timeout: FILE_MANAGER_MS }, (e) => (e && !(platform === 'win32' && typeof e.code === 'number') ? reject(fail()) : resolve()));
    } catch (_) { reject(fail()); }
  });
}

/*
 * conversation  the page's Claude Code conversation
 * engine()      the Claude Code engine, or null while it has not started
 * post(msg)     posts to the page
 * title()       the conversation's title now
 * active()      whether the page is the editor in front (Review Session Changes picks it)
 * send(text)    sends a message as the page's message box sends one; without it, the text goes back to the box
 *               ('draft') for the user to send
 * passesWords   whether run(name, text) is given what was typed after a command: the commands that take words
 *               (COMMANDS' `words`) say so to the page only then, so that none of what is typed is lost
 * addMcpServer(o)  optional: adds an MCP server with `claude mcp add` (src/host/claude-mcp-add.js add()), for the MCP
 *               servers dialog's Add server, which is offered only with it
 * onCommands()  optional: has the page given pageCommands() again, which happens when the account's rows (Switch
 *               account, Sign out) come or go
 * onSignIn(on)  optional: told when the page's sign-in page comes (true) or goes (false), as signInUp() then says
 * wholeItems()  optional: Promise of { items, whole }, the view's items from every turn of the conversation (the chat
 *               panel's wholeItems()), for an Export session the program cannot write
 * hasRows()     optional: whether the conversation has a row yet; an Export session of one with none starts no program
 * execFile      for checks: child_process.execFile, which asks a remote window's machine to show a folder
 * env           for checks: the environment the extension runs in
 * modeLineFile  for checks: the file the closed auto mode lines are kept in (claude-mode-line-kept.js fileOf())
 * limitFile     for checks: the file the closed usage warnings are kept in (claude-limit-kept.js fileOf())
 * noticeFile    for checks: the file the warnings closed for good are kept in (claude-notice-kept.js fileOf())
 * Returns { pageCommands(), runs(name), run(name, text), onEvent(ev), onMessage(msg), review(), signInUp(), dispose() },
 * or null for a conversation whose engine gives none of this; signInUp() is whether the page shows its sign-in page over
 * the conversation now.
 */
function createClaudeExtras({ vscode, conversation, engine = () => null, post, title = () => '', active = () => false, log = () => {}, send = null, passesWords = false,
  addMcpServer = null, onCommands = null, onSignIn = null, wholeItems = null, hasRows = () => true, execFile = childProcess.execFile, env = process.env,
  modeLineFile = modeLineKept.fileOf(), limitFile = limitKept.fileOf(), noticeFile = noticeKept.fileOf() }) {
  const conv = conversation;
  if (!conv || typeof conv.readSessionChanges !== 'function') return null;
  const has = (name) => typeof conv[name] === 'function';
  /* Throws for a call the conversation does not have. */
  const own = (name) => { if (!has(name)) throw Object.assign(new Error('Claude Code does not give this here.'), { code: 'unavailable' }); };
  const read = (name) => { try { return has(name) ? conv[name]() : null; } catch (_) { return null; } };
  const say = (m) => { try { post(m); } catch (_) { /* the page has gone */ } };
  const eng = () => { try { const e = engine(); return e && typeof e === 'object' ? e : null; } catch (_) { return null; } };
  let disposed = false;
  let lastAuto = '';
  /* Whether the page has said it is up ('claudeReady'); ready() then sends it the auto mode message in full. */
  let pageUp = false;
  let opened = 0;
  /* The conversation's programRun() as the page last heard of it, null before the page is up. */
  let lastRun = null;

  acquire(vscode);
  const self = {};
  instances.add(self);

  const totals = (t) => ({ count: t && Number(t.count) > 0 ? Number(t.count) : t && Array.isArray(t.files) ? t.files.length : 0,
    added: (t && Number(t.added)) || 0, removed: (t && Number(t.removed)) || 0 });
  const modeNow = () => {
    const list = read('options');
    const o = (Array.isArray(list) ? list : []).find((x) => x && x.id === 'mode');
    return o ? String(o.value || '') : '';
  };
  const closedLines = modeLineKept.createReader(modeLineFile);
  /* The page's auto mode message now, and its key: a message that would say the same is not sent again. */
  const autoNow = () => {
    const auto = read('autoMode');
    const closed = closedLines();
    const mode = modeNow();
    return { key: JSON.stringify([auto, mode, closed]),
      msg: { type: 'claudeAuto', auto: auto && typeof auto === 'object' ? auto : null, mode, ...(closed.length ? { closed } : {}) } };
  };
  function postAuto(force) {
    const { key, msg } = autoNow();
    if (!force && key === lastAuto) return;
    lastAuto = key;
    say(msg);
  }
  function tellDialogs() {
    tellEngine(eng(), log);
  }

  /* The messages from other sessions the program holds for the user's review, as a page that opens after they were held
     draws them ('claudeHeldMessages' { cards }), and what of "always deliver" is on ('claudeAlwaysDeliver'). */
  function postHeld() {
    if (has('heldMessages')) {
      Promise.resolve().then(() => conv.heldMessages()).then((cards) => { if (!disposed) say({ type: 'claudeHeldMessages', cards: Array.isArray(cards) ? cards : [] }); },
        (e) => log(`the held messages could not be read: ${messageOf(e)}`));
    }
    if (has('alwaysDeliver')) { const a = read('alwaysDeliver'); say({ type: 'claudeAlwaysDeliver', ...(a && typeof a === 'object' ? a : { scope: '' }) }); }
  }

  /* The warning that prompt caching is off as the program said it (`off`, { tag, text }, or none), with the tags closed
     for good here. */
  const cachingOffSays = (off) => {
    let closed = [];
    try { closed = noticeKept.closedTags(noticeFile); } catch (_) { closed = []; }
    return { type: 'claudeCachingOff', tag: off && typeof off.tag === 'string' ? off.tag : '', text: off && typeof off.text === 'string' ? off.text : '', closed };
  };
  /* When the sign-in expires: what `claude auth status --json` last said (null before it answers, and where it does
     not), the time the last result gave ('' for none), and whether the page was told of one. */
  let signInStatusNow = null;
  let resultExpiresAt = '';
  let expiryTold = false;
  /* The later of two times, as the program gives them; '' for neither. */
  const laterOf = (a, b) => {
    const ms = [a, b].filter((x) => typeof x === 'string' && x).map((x) => ({ x, t: Date.parse(x) })).filter((v) => Number.isFinite(v.t));
    return ms.length ? ms.reduce((p, q) => (q.t > p.t ? q : p)).x : '';
  };
  /* When the sign-in expires, with how the program signs in (what `claude auth status` says, else the engine) and
     whether the prompt to sign in is turned off. */
  const expirySays = (at) => {
    const st = signInStatusNow;
    const signIn = st ? (st.loggedIn && st.authMethod === 'claude.ai' ? 'claudeAi' : st.authMethod || 'none') : signInMethod() || '';
    return { type: 'claudeSignInExpiry', at: typeof at === 'string' ? at : '', signIn, promptOff: loginPromptOff(vscode) === true };
  };
  /* Tells the page when the sign-in expires now, once there is a time or the page was told of one before. */
  function postExpiry() {
    const at = laterOf(signInStatusNow && signInStatusNow.loginExpiresAt, resultExpiresAt);
    if (!at && !expiryTold) return;
    expiryTold = !!at;
    say(expirySays(at));
  }
  /* Reads `claude auth status --json` for this conversation's channel and folder: the engine's read for the window, or
     a new one (`again`). A command that fails or takes too long says nothing. */
  function readSignInStatus(again) {
    const e = eng();
    if (!e || typeof e.signInStatus !== 'function') { postExpiry(); return; }
    Promise.resolve().then(() => e.signInStatus({ channel: channelNow() || '', cwd: typeof conv.cwd === 'string' ? conv.cwd : '', ...(again ? { again: true } : {}) }))
      .then((st) => { if (disposed) return; signInStatusNow = st && typeof st === 'object' ? st : null; postExpiry(); }, () => { if (!disposed) postExpiry(); });
  }
  /* The account the engine names for this conversation: when it changes (a sign-in elsewhere, another account, a
     sign-out), `claude auth status` is read again. */
  let accountSeen = null;
  const accountNamed = () => {
    const info = accountNow();
    const d = info && info.details && typeof info.details === 'object' ? info.details : {};
    const a = d.account && typeof d.account === 'object' ? d.account : {};
    return `${signInMethod() || ''}|${typeof a.email === 'string' ? a.email : ''}`;
  };
  function ready() {
    say({ type: 'claudeChanges', ...totals(read('sessionChanges')) });
    say({ type: 'claudeCache', record: read('promptCache'), opened: true });
    /* Prompt caching turned off, as the program that runs said it before the page opened. */
    const off = read('promptCachingOff');
    if (off && typeof off === 'object' && off.tag) say(cachingOffSays(off));
    /* A sign-in command running, or failed, as the page opens. */
    const auth = read('authStatus');
    if (auth && typeof auth === 'object' && auth.state) say({ type: 'claudeAuth', status: plainOf(auth, RESULT_MAX) });
    pageUp = true;
    lastRun = has('programRun') ? read('programRun') : null;
    /* When the sign-in expires: as a result said it before the page opened, and as `claude auth status` says it. */
    const expires = read('signInExpiresAt');
    resultExpiresAt = typeof expires === 'string' ? expires : '';
    expiryTold = false;
    accountSeen = accountNamed();
    readSignInStatus(false);
    postAuto(true);
    tellDialogs();
    postHeld();
    followAccount();
    signInShown = false;
    signInShownFailed = false;
    signInShownForced = '';
    signInClosed = false;
    signingIn = false;
    signInAsked = false;
    if (signInWanted()) { signInShown = true; signInShownFailed = failedNow(); signInShownForced = forcedNow(); say(signInSays(true, signInShownFailed, signInShownForced)); }
    noteSignIn();
  }
  /* Answers held message `holdId` with `choice`, as the engine's answerHeldMessage(): an "always" one the page sent
     without `confirmed` is asked here, each of the engine's confirmations in VS Code's modal, and answered again with
     the holds once the user accepted them all; { result: 'went-back' } when one was declined. */
  async function answerHeld(holdId, choice, confirmed) {
    own('answerHeldMessage');
    const r = await conv.answerHeldMessage(holdId, choice, confirmed ? { confirmed } : {});
    if (confirmed || !r || r.result !== 'confirm') return r;
    for (const c of Array.isArray(r.confirm) ? r.confirm : []) {
      const accept = String((c && c.accept) || 'OK');
      const picked = await vscode.window.showWarningMessage(String((c && c.title) || ''), { modal: true, detail: String((c && c.detail) || '') }, String((c && c.decline) || 'Go back'), accept);
      if (picked !== accept || disposed) return { result: 'went-back' };
    }
    return conv.answerHeldMessage(holdId, choice, { confirmed: Array.isArray(r.holds) ? r.holds : [] });
  }
  /* Claude Code's user settings file in the editor, made as {} when it is not there, as Claude Code's panel opens it. */
  async function openUserSettings() {
    const file = userSettingsFile(vscode, channelNow());
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '{}\n', { flag: 'wx' }); } catch (e) { if (!e || e.code !== 'EEXIST') throw e; }
    await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false });
  }
  /* Runs `fn` for a page's message and answers it with `type` { seq, ok, data } or { seq, ok: false, error }. */
  function answerWith(type, seq, fn) {
    Promise.resolve().then(fn).then((data) => { if (!disposed) say({ type, seq, ok: true, data: data === undefined ? null : data }); },
      (err) => { log(`a Claude Code page's ${type} failed: ${messageOf(err)}`); if (!disposed) say({ type, seq, ok: false, error: errorFor(err) }); });
  }

  /* Opens the session's changes in a multi-file diff, replacing the tab `replaces` (a set of an earlier opening). */
  async function review(replaces) {
    let sum;
    try { sum = await conv.readSessionChanges(); } catch (e) { say({ type: 'note', text: `The session's changes could not be read: ${messageOf(e)}` }); return 'failed'; }
    const files = (sum && Array.isArray(sum.files) ? sum.files : []).filter((f) => f && typeof f.path === 'string' && f.path);
    say({ type: 'claudeChanges', ...totals({ count: files.length, added: sum && sum.added, removed: sum && sum.removed }) });
    if (!files.length) {
      Promise.resolve(noticeTime.info(vscode, 'No changes to show for this session.')).catch(() => {});
      return 'empty';
    }
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const uris = [];
    const resources = [];
    const skipped = files.filter((f) => SKIPPED[f.state]);
    let budget = DIFF_BUDGET;
    for (const f of files.filter((x) => !SKIPPED[x.state])) {
      let t = null;
      try { t = await conv.sessionChangeText(f.path); } catch (_) { t = null; }
      const before = t && typeof t.before === 'string' ? t.before : null;
      const now = t && typeof t.now === 'string' ? t.now : null;
      const size = (before ? before.length : 0) + (now ? now.length : 0);
      if (!t || (before == null && now == null) || size > budget) { skipped.push({ ...f, state: size > budget ? 'tooLarge' : f.state }); continue; }
      budget -= size;
      /* Both sides keep the file's own path, which the diff names it by and takes its language from; the opening and
         the side go in the query, as Claude Code's panel writes them. */
      const side = (which, text) => {
        const uri = vscode.Uri.from({ scheme: CHANGES_SCHEME, path: vscode.Uri.file(f.path).path, query: `${id}/${which}` });
        docs.set(uri.toString(), text);
        uris.push(uri.toString());
        return uri;
      };
      resources.push({ originalUri: before != null ? side('before', before) : undefined, modifiedUri: now != null ? side('now', now) : undefined });
    }
    if (resources.length) {
      const source = vscode.Uri.from({ scheme: CHANGES_LIST_SCHEME, path: `/${id}` });
      sets.push({ id, source: source.toString(), uris, owner: self });
      while (sets.length > KEEP_SETS) for (const u of sets.shift().uris) docs.delete(u);
      publishTabs(vscode);
      opened++;
      await vscode.commands.executeCommand('_workbench.openMultiDiffEditor', { multiDiffSourceUri: source, title: changesTitle(title()), resources });
      if (replaces) closeTabsOf(replaces);
    }
    const line = skippedLine(skipped);
    if (line) Promise.resolve(noticeTime.info(vscode, line)).catch(() => {});
    return resources.length ? (skipped.length ? 'partial' : 'opened') : 'empty';
  }
  /* Closes the tabs of an earlier set of changes, once its replacement is open. */
  function closeTabsOf(set) {
    const groups = vscode.window && vscode.window.tabGroups ? vscode.window.tabGroups : null;
    if (!groups) return;
    const mine = (u) => u && u.scheme === CHANGES_SCHEME && String(u.query || '').startsWith(`${set.id}/`);
    const tabs = groups.all.flatMap((g) => g.tabs).filter((t) => {
      const diffs = t.input && Array.isArray(t.input.textDiffs) ? t.input.textDiffs : null;
      return diffs && diffs.some((d) => mine(d.original) || mine(d.modified));
    });
    if (tabs.length) Promise.resolve(groups.close(tabs, true)).catch(() => {});
  }

  /* What fills dialog `kind` (FILLED: 'status', 'sandbox', 'skills', 'plugins', 'hooks', 'permissions', 'memory', 'tags'
     or 'outputStyle'), sent to the page under `seq`. With `start` false the skills are read only from a program that
     runs, as the Slash commands dialog asks for them. */
  async function fill(kind, seq, again = false, { start = true, page: at = '' } = {}) {
    /* When the MCP servers dialog's servers cannot be read, its answer still offers Add server where the host can add
       one, as the panel's dialog shows it beside the failure. */
    const unread = kind === 'status' && at === 'mcp' && typeof addMcpServer === 'function' ? { mcpAdd: true } : {};
    const answer = (fields) => { if (!disposed) say({ type: 'claudeDialog', kind, seq, ...(again ? { again: true } : {}), ...(fields.data ? {} : unread), ...fields }); };
    /* The Status dialog's MCP servers page, the panel's MCP servers dialog: the servers alone, from the program that
       runs or is started for it, with what the dialog can do to them. */
    if (kind === 'status' && at === 'mcp' && has('mcpServers')) {
      try {
        const r = await conv.mcpServers();
        if (!r || r.error || !Array.isArray(r.mcpServers)) { answer({ state: 'ready', data: null, error: String((r && r.error) || 'Claude Code gave nothing.').slice(0, MAX_ERROR) }); return; }
        answer({ state: 'ready', data: { mcpServers: r.mcpServers, connectorsPending: r.connectorsPending === true, ...mcpCan() } });
      } catch (err) { answer({ state: 'ready', data: null, error: messageOf(err) }); }
      return;
    }
    if (kind === 'plugins') {
      const e = eng();
      if (!e || typeof e.listPlugins !== 'function') { answer({ state: 'ready', data: null, error: 'Claude Code has not started yet.' }); return; }
      const ask = (available) => e.listPlugins({ cwd: conv.cwd || '', channel: channelNow(), available, ...(available ? {} : { conversation: conv.id }) });
      let first;
      try { first = await ask(false); } catch (err) { answer({ state: 'ready', data: null, error: messageOf(err) }); return; }
      /* Which of a plugin's Update and Configure options the engine can do, which the dialog offers only then. */
      const can = { update: typeof e.updatePlugin === 'function', options: typeof e.pluginOptions === 'function' && typeof e.savePluginOptions === 'function' };
      answer({ state: 'ready', data: first && typeof first === 'object' && !Array.isArray(first) ? { ...first, can } : first, more: !(first && first.error) });
      if (first && first.error) return;
      try {
        const all = await ask(true);
        answer({ state: 'more', data: { available: all && Array.isArray(all.available) ? all.available : [], ...(all && all.error ? { error: String(all.error).slice(0, MAX_ERROR) } : {}) } });
      } catch (err) { answer({ state: 'more', data: { available: [], error: messageOf(err) } }); }
      return;
    }
    /* The feedback box's words and whether a report is taken: the conversation's feedback field, read now. */
    if (kind === 'feedback') {
      const f = read('feedback');
      answer({ state: 'ready', data: f && typeof f === 'object' ? f : null, ...(f && typeof f === 'object' ? {} : { error: 'Claude Code does not take reports here.' }) });
      return;
    }
    if (kind === 'usage') {
      /* The Account and usage dialog: the figures the engine keeps for this conversation (its accountInfo's `details`),
         asked of its program again first where the engine can (refreshUsage), as Claude Code's dialog asks get_usage
         each time it opens, so that the time the conversation has run is as of now. Until then the dialog is given what
         the engine keeps already (state 'loading'), whose account it shows at once, as Claude Code's dialog draws its
         Account section from the sign-in it holds while get_usage is awaited. While it stays open, the usage windows
         the program says changed are sent to it again (followUsage). That is the dialog, whose requests are numbered
         from 1, and not Learn Claude Code's gate: the gate numbers its requests below 1 (media/learn.js GATE_SEQ) and
         only needs to know whether the checklist shows. */
      if (seq > 0) usageSeq = seq;
      const e = eng();
      const kept = () => { try { return e && typeof e.accountInfo === 'function' ? e.accountInfo(conv.id) : null; } catch (_) { return null; } };
      const detailsOf = (i) => (i && typeof i === 'object' && typeof i.then !== 'function' ? plainOf(i.details, USAGE_MAX) : undefined);
      let info = null;
      if (e && typeof e.refreshUsage === 'function') {
        const before = detailsOf(kept());
        if (before) answer({ state: 'loading', data: before });
        try { info = await e.refreshUsage(conv.id); } catch (_) { info = null; }
        if (disposed) return;
      }
      if (!info || typeof info !== 'object') info = kept();
      const details = detailsOf(info);
      answer(details ? { state: 'ready', data: details } : { state: 'ready', data: null, error: e ? 'Claude Code has not reported this session\u2019s account yet.' : 'Claude Code has not started yet.' });
      return;
    }
    const c = COMMANDS.find((x) => x.kind === kind);
    if (!c || !has(c.call)) { answer({ state: 'ready', data: null, error: 'Claude Code does not give this here.' }); return; }
    try {
      let data = kind === 'skills' && start === false ? await conv.skillsInfo({ start: false }) : await conv[c.call]();
      /* The Status dialog turns the MCP servers on or off and connects them again where the conversation can. */
      if (kind === 'status' && data && typeof data === 'object' && has('mcpToggle') && has('mcpReconnect')) data = { ...data, mcpActions: true };
      /* Its MCP servers page adds one where the host can (Add server). */
      if (kind === 'status' && data && typeof data === 'object' && typeof addMcpServer === 'function') data = { ...data, mcpAdd: true };
      answer({ state: 'ready', data: data && typeof data === 'object' ? data : null, ...(data && data.error ? { error: String(data.error).slice(0, MAX_ERROR) } : !data ? { error: 'Claude Code gave nothing.' } : {}) });
    } catch (err) { answer({ state: 'ready', data: null, error: messageOf(err) }); }
  }
  /* What the MCP servers dialog can do to the servers here: mcpPage marks its list of servers. */
  const mcpCan = () => ({ mcpPage: true, ...(has('mcpToggle') && has('mcpReconnect') ? { mcpActions: true } : {}),
    ...(has('mcpAuthenticate') && has('mcpClearAuth') && has('mcpSubmitCallback') ? { mcpAuth: true } : {}),
    ...(has('mcpRemove') ? { mcpRemove: true } : {}), ...(typeof addMcpServer === 'function' ? { mcpAdd: true } : {}) });
  /* Whether the browser may not reach the program's sign-in address on this machine (localhost), as in a remote window
     or VS Code in a browser: then the dialog offers to paste the address the browser was sent to. */
  const localhostMayFail = () => {
    const env = vscode.env || {};
    return !!env.remoteName || !!(vscode.UIKind && env.uiKind === vscode.UIKind.Web);
  };
  /* Opens the sign-in page an MCP server's sign-in gives. */
  async function openSignIn(link) {
    try { await vscode.env.openExternal(vscode.Uri.parse(link)); } catch (e) { log(`the sign-in page could not be opened: ${messageOf(e)}`); }
  }
  /* One change of a dialog's, `kind` with the page's `m`: resolves to what it read back. */
  async function change(kind, m) {
    const e = eng();
    /* The conversation goes with each plugin call, so that the list read back has its program's MCP servers' statuses. */
    const where = { cwd: conv.cwd || '', channel: channelNow(), conversation: conv.id };
    const id = str(m.id);
    const scope = SCOPE_NAMES.includes(m.scope) ? m.scope : undefined;
    const need = (name) => { if (!e || typeof e[name] !== 'function') throw Object.assign(new Error('Claude Code has not started yet.'), { code: 'unavailable' }); return e; };
    switch (kind) {
      case 'pluginInstall': return need('installPlugin').installPlugin({ id, scope: scope || 'user', ...where });
      case 'pluginUninstall': return need('uninstallPlugin').uninstallPlugin({ id, scope, keepData: m.keepData === true, ...where });
      case 'pluginEnable': return need('setPluginEnabled').setPluginEnabled({ id, enabled: m.enabled === true, ...(scope ? { scope } : {}), ...where });
      case 'pluginList': return need('listPlugins').listPlugins({ ...where, ...(id ? { dataSizeOf: id } : {}) });
      case 'pluginUpdate': return need('updatePlugin').updatePlugin({ id, ...(UPDATE_SCOPES.includes(m.scope) ? { scope: m.scope } : {}), ...where });
      case 'pluginOptions': return need('pluginOptions').pluginOptions({ id, ...where });
      case 'pluginOptionsSave': return need('savePluginOptions').savePluginOptions({ id, values: plainOf(m.values, RESULT_MAX) || {}, ...where });
      case 'pluginReload': return need('reloadPlugins').reloadPlugins();
      case 'marketAdd': return need('addMarketplace').addMarketplace({ source: str(m.source, 2000), ...(m.fromLink === true ? { fromLink: true } : {}), ...where });
      case 'marketRemove': return need('removeMarketplace').removeMarketplace({ name: str(m.name, 200), ...where });
      case 'marketRefresh': return need('refreshMarketplace').refreshMarketplace({ name: str(m.name, 200), ...where });
      case 'mcpStatus': {
        /* The servers alone (mcpStatus), which does not start the program; an engine without it gives them with Status. */
        const r = has('mcpStatus') ? await conv.mcpStatus() : (own('statusInfo'), await conv.statusInfo());
        if (!r || r.error || !Array.isArray(r.mcpServers)) throw Object.assign(new Error(String((r && r.error) || 'Claude Code gave nothing.')), { code: 'unavailable' });
        return { mcpServers: r.mcpServers };
      }
      /* An MCP server of the running program turned on or off, or connected again: the servers as they are after it. */
      case 'mcpToggle': own('mcpToggle'); return conv.mcpToggle(str(m.name, 200), m.enabled === true);
      case 'mcpReconnect': own('mcpReconnect'); return conv.mcpReconnect(str(m.name, 200));
      /* The MCP servers dialog's list read again, as it does after each change and while a server connects. */
      case 'mcpServers': {
        own('mcpServers');
        const r = await conv.mcpServers();
        if (!r || r.error || !Array.isArray(r.mcpServers)) throw Object.assign(new Error(String((r && r.error) || 'Claude Code gave nothing.')), { code: 'unavailable' });
        return { mcpServers: r.mcpServers, connectorsPending: r.connectorsPending === true };
      }
      /* Sign in: the program's sign-in page opened in the browser, as the panel opens it; a web page alone. */
      case 'mcpAuth': {
        own('mcpAuthenticate');
        const r = await conv.mcpAuthenticate(str(m.name, 500));
        const link = r && typeof r.authUrl === 'string' && /^https?:\/\//i.test(r.authUrl) ? r.authUrl : '';
        if (link) await openSignIn(link);
        return { authUrl: link, requiresUserAction: !!(r && r.requiresUserAction), localhostRedirectMayFail: localhostMayFail() };
      }
      case 'mcpClearAuth': own('mcpClearAuth'); return conv.mcpClearAuth(str(m.name, 500));
      case 'mcpCallback': own('mcpSubmitCallback'); return conv.mcpSubmitCallback(str(m.name, 500), str(m.url, 8000));
      case 'mcpRemove': own('mcpRemove'); return conv.mcpRemove(str(m.name, 500), str(m.scope, 20));
      /* A server added to Claude Code's settings for the scope picked, which the next session has. */
      case 'mcpAdd':
        if (typeof addMcpServer !== 'function') throw Object.assign(new Error('Claude Code does not add servers here.'), { code: 'unavailable' });
        return addMcpServer({ name: str(m.name, 200), scope: str(m.scope, 20), config: plainOf(m.config, RESULT_MAX) || {}, cwd: typeof conv.cwd === 'string' ? conv.cwd : '', channel: channelNow() });
      case 'feedbackSubmit': return submitReport(str(m.text, FEEDBACK_MAX));
      case 'feedbackShow': own('feedbackFolder'); return showReport(str(m.bundlePath, 4096));
      case 'restart': own('restartProgram'); return conv.restartProgram();
      case 'sandbox': own('setSandboxSetting'); return conv.setSandboxSetting(m.edit && typeof m.edit === 'object' ? m.edit : {});
      case 'tagsFind': own('spendTags'); return conv.spendTags(plainOf(m.find, RESULT_MAX));
      case 'tagsSet': own('setSpendTags'); return conv.setSpendTags(str(m.wire, 10000) || null);
      case 'outputStyleSet': own('setOutputStyle'); return conv.setOutputStyle(str(m.name, 200));
      case 'outputStyleCreate': own('outputStyles'); own('reloadOutputStyles'); return createStyle(plainOf(m.draft, RESULT_MAX) || {}, m.level, m.replace === true);
      case 'skill': own('setSkillState'); return conv.setSkillState(str(m.name), str(m.state, 40));
      case 'hookEdit': own('editHook'); return conv.editHook(m.edit && typeof m.edit === 'object' ? m.edit : {});
      case 'ruleAdd': own('addPermissionRules');
        return conv.addPermissionRules((Array.isArray(m.rules) ? m.rules : []).slice(0, 100).map((r) => str(r, RULE_MAX)), str(m.behavior, 10), str(m.destination, 40));
      case 'ruleRemove': own('removePermissionRule'); return conv.removePermissionRule(str(m.rule, RULE_MAX), str(m.behavior, 10), str(m.source, 40));
      case 'memorySetting': own('setMemorySetting'); return conv.setMemorySetting(str(m.setting, 40), m.enabled === true);
      case 'memoryRead': own('readMemoryFile'); return conv.readMemoryFile(rowOf(m.row));
      case 'memoryWrite': {
        own('writeMemoryFile');
        const row = rowOf(m.row);
        const r = await conv.writeMemoryFile(row, str(m.content, MEMORY_MAX + 1), m.version);
        if (isIndex(row)) restartNotice('its memory index', 'Restart Claude');
        return r;
      }
      case 'memoryDelete': own('deleteMemoryFile'); return conv.deleteMemoryFile(rowOf(m.row), m.version);
      case 'memoryOpen': {
        /* A memory of the list: read first, which checks it is one the dialog lists, then shown in the editor. */
        own('readMemoryFile');
        const row = rowOf(m.row);
        await conv.readMemoryFile(row);
        await openMemory(row.path);
        if (isIndex(row)) restartNotice('its memory index', 'After editing, restart Claude');
        return { path: row.path };
      }
      case 'instructionsOpen': {
        own('memoryFileToOpen');
        const r = await conv.memoryFileToOpen(rowOf(m.row));
        await openMemory(r.path);
        restartNotice('instruction files', 'After editing, restart Claude');
        return r;
      }
      case 'memoryFolderOpen': {
        own('memoryFolderToOpen');
        const r = await conv.memoryFolderToOpen(rowOf(m.row));
        if (r && r.path && !r.missing) {
          try { await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(r.path)); } catch (_) { throw new Error(`Couldn’t show ${r.path} in a file manager on this machine.`); }
        }
        return r;
      }
      case 'settingsFileOpen': {
        const file = str(m.file, 4096);
        if (!path.isAbsolute(file) || !SETTINGS_FILE.test(path.basename(file))) throw Object.assign(new Error('Not a settings file.'), { code: 'invalid' });
        await vscode.window.showTextDocument(vscode.Uri.file(file), { preview: false });
        return true;
      }
      default: throw Object.assign(new Error('Not a change this dialog makes.'), { code: 'invalid' });
    }
  }
  const CHANGES = Object.freeze(['pluginInstall', 'pluginUninstall', 'pluginEnable', 'pluginList', 'pluginReload', 'marketAdd', 'marketRemove', 'marketRefresh', 'mcpStatus',
    'restart', 'sandbox', 'skill', 'hookEdit', 'ruleAdd', 'ruleRemove', 'memorySetting', 'memoryRead', 'memoryWrite', 'memoryDelete', 'memoryOpen',
    'instructionsOpen', 'memoryFolderOpen', 'settingsFileOpen', 'pluginUpdate', 'pluginOptions', 'pluginOptionsSave', 'tagsFind', 'tagsSet',
    'outputStyleSet', 'outputStyleCreate', 'feedbackSubmit', 'feedbackShow', 'mcpToggle', 'mcpReconnect', 'mcpAdd',
    'mcpServers', 'mcpAuth', 'mcpClearAuth', 'mcpCallback', 'mcpRemove']);
  /*
   * Report a problem, as Claude Code's panel sends the feedback box's words and then says how it went in a notification:
   * the panel's error; or, for a report saved on this machine, where it is, with Show folder; or the thanks with the
   * report's id. The page's box has closed by then, as the panel's closes once Send is pressed, so a report the
   * conversation cannot be asked for, or whose call fails, is said in an error notification as well, worded as the
   * panel words a report that was to be sent or saved. Resolves to submitFeedback()'s answer, { feedbackId, notice,
   * bundlePath? }; rejects with its error.
   */
  async function submitReport(text) {
    let r;
    try {
      own('submitFeedback');
      r = await conv.submitFeedback(text);
    } catch (e) {
      r = { error: `${savesHere() ? "Couldn't save the report to this computer" : "Couldn't send feedback"}: ${messageOf(e)}` };
    }
    if (!r || typeof r !== 'object' || r.error || typeof r.notice !== 'string') {
      const why = String((r && r.error) || "Couldn't send feedback: Claude Code did not answer.").slice(0, MAX_ERROR);
      Promise.resolve(noticeTime.error(vscode, why)).catch(() => {});
      throw Object.assign(new Error(why), { code: 'failed' });
    }
    if (typeof r.bundlePath === 'string' && r.bundlePath) {
      Promise.resolve(noticeTime.info(vscode, r.notice, SHOW_FOLDER)).then((pick) => {
        if (pick !== SHOW_FOLDER || disposed) return;
        showReport(r.bundlePath).catch((e) => Promise.resolve(noticeTime.error(vscode, messageOf(e))).catch(() => {}));
      }, () => {});
    } else Promise.resolve(noticeTime.info(vscode, r.notice)).catch(() => {});
    return r;
  }
  /* Whether this conversation's reports are saved on this machine rather than sent, as its feedback() field says. */
  const savesHere = () => {
    try { const f = has('feedback') ? conv.feedback() : null; return !!(f && f.savesLocally); } catch (_) { return false; }
  };
  /* A saved report's folder shown in a file manager (Show folder): resolves to { folder }; rejects with the panel's words
     for a file that is not a report of this conversation's Claude Code folder, or a folder no file manager here shows. */
  async function showReport(file) {
    const r = await conv.feedbackFolder(file);
    if (!r || r.error || typeof r.folder !== 'string' || !r.folder) throw Object.assign(new Error(String((r && r.error) || 'The report cannot be shown.').slice(0, MAX_ERROR)), { code: 'unavailable' });
    await showFolder(vscode, r.folder, { execFile });
    return { folder: r.folder };
  }
  /* A row of the Memory dialog as the page sends it back: a copy of its plain fields. */
  const rowOf = (row) => plainOf(row, RESULT_MAX) || {};
  /* The memory files this conversation opened in the editor, by path, with the file each was (as Claude Code's panel
     keeps them): the ones Restart Claude saves first. */
  const openedMemory = new Map();
  /* A file as the panel tells one from another: a plain file of one link, by its device and inode, read as bigints as
     the panel reads them. An NTFS file id passes 2^53 once its record has been reused often, and as Numbers two
     neighbouring ids are equal. */
  const identityOf = (p) => { try { const s = fs.lstatSync(p, { bigint: true }); return s.isFile() && s.nlink === 1n ? `${s.dev}:${s.ino}` : ''; } catch (_) { return ''; } };
  async function openMemory(p) {
    if (typeof p !== 'string' || !path.isAbsolute(p)) throw Object.assign(new Error(`${p} is not an absolute memory file path`), { code: 'invalid' });
    const id = identityOf(p);
    if (id) openedMemory.set(p, id);
    await vscode.window.showTextDocument(vscode.Uri.file(p), { preview: false });
  }
  /* Saves the opened memory files the editor has changes of; one that is another file now is not saved, and says so. */
  async function saveOpened() {
    const kept = [];
    const dropped = [];
    for (const [p, id] of openedMemory) {
      if (identityOf(p) === id) kept.push(p);
      else { openedMemory.delete(p); dropped.push(p); }
    }
    const docs = (vscode.workspace && Array.isArray(vscode.workspace.textDocuments) ? vscode.workspace.textDocuments : [])
      .filter((d) => d && d.isDirty && d.uri && d.uri.scheme === 'file');
    const changed = [];
    for (const d of docs) {
      if (kept.includes(d.uri.fsPath)) { if (!(await d.save())) throw new Error(`${d.uri.fsPath} could not be saved`); }
      else if (dropped.includes(d.uri.fsPath)) changed.push(d.uri.fsPath);
    }
    if (changed.length) throw new Error(`${changed.join(', ')} changed on disk after it was opened and was not saved`);
  }
  /* The memory index, which the session reads when it starts, as the other memories are not. */
  const isIndex = (row) => row.name === 'MEMORY.md';
  /* As Claude Code's panel does after an instruction file or the memory index is opened, and after the index is saved:
     says the session reads it when it starts, and on Restart Claude saves the opened memory files and restarts the
     program. */
  function restartNotice(what, lead) {
    Promise.resolve(noticeTime.info(vscode, `Claude reads ${what} when a session starts. ${lead} to apply changes to the current session.`, 'Restart Claude'))
      .then(async (pick) => {
        if (pick !== 'Restart Claude' || disposed) return;
        try { await saveOpened(); } catch (e) { say({ type: 'note', text: `${messageOf(e)}, so Claude restarted with the file as last saved.` }); }
        try { if (has('restartProgram')) await conv.restartProgram(); } catch (e) { say({ type: 'note', text: `Couldn’t restart Claude: ${messageOf(e)}` }); }
      }, () => {});
  }
  const channelNow = () => {
    const o = (Array.isArray(read('options')) ? read('options') : []).find((x) => x && x.id === 'channel');
    return o ? String(o.value || '') : '';
  };
  /* The names of the program's commands, as it lists them now. */
  const programCommands = () => new Set((Array.isArray(read('commands')) ? read('commands') : []).filter((c) => c && typeof c.name === 'string').map((c) => c.name));
  /* Whether the conversation's field `name` says `productDisabled: true` now: a turn said the organization refuses
     feedback, on which Claude Code's panel takes Report a problem out of its menu and keeps /feedback and /bug, to say
     so when picked. Before the program has said anything, and while it refuses reports for another cause, Report a
     problem is listed too. */
  const hidden = (name) => { const v = read(name); return !!v && typeof v === 'object' && v.productDisabled === true; };
  /* `rows`: whether the menu lists the account's commands now (accountRows). */
  const shown = (rows = accountRows()) => {
    const theirs = programCommands();
    const e = eng();
    return COMMANDS.filter((c) => (!c.call || has(c.call)) && (!c.program || theirs.has(c.program))
      && (!c.engineCall || (e && typeof e[c.engineCall] === 'function')) && (!c.account || rows));
  };
  /* The account's commands while the menu does not list them, which the page takes only typed in full, to say they
     are not available here, as Claude Code's panel answers /login and /logout then; not one the program lists itself,
     which the panel leaves to the program, and none while the engine says nothing of how the program signs in. */
  const unlistedNow = (rows = accountRows()) => {
    if (rows || signInMethod() === null) return [];
    const theirs = programCommands();
    return COMMANDS.filter((c) => c.account && !theirs.has(c.name));
  };
  const named = (name) => {
    const rows = accountRows();
    const match = (c) => c.name === name || (c.aliases || []).includes(name);
    return shown(rows).find(match) || unlistedNow(rows).find(match);
  };
  /* Text the page sends as its message box sends it; without `send`, it goes back to the box. */
  const passOn = (text) => {
    if (typeof send === 'function') { try { return Promise.resolve(send(text)).then(() => true, (e) => { say({ type: 'note', text: messageOf(e) }); return false; }); } catch (e) { say({ type: 'note', text: messageOf(e) }); return false; } }
    say({ type: 'draft', text });
    return true;
  };
  const note = (text) => say({ type: 'note', text });
  /*
   * The Account and usage dialog's Fix, as Claude Code's panel sends it: get_usage asked again (refreshUsage, else what
   * the engine keeps), and while it still gives a fix for the day or the week, the `messages` of the one the dialog
   * showed sent in their order, each once the one before it is in the conversation. Each goes as `send` hands on the
   * page's text: `/effort <level>` as the message box's /effort <level> goes on (run() below), which the engine takes as
   * the effort command, and the others as a message handed to the conversation, which waits behind a running turn.
   * A fix gone by then, a message not taken, or any that fails says so in the panel's warning (FIX_UNSENT).
   */
  async function usageFix(messages) {
    try {
      const e = eng();
      let info = null;
      if (e && typeof e.refreshUsage === 'function') info = await e.refreshUsage(conv.id);
      if (!info || typeof info !== 'object') info = e && typeof e.accountInfo === 'function' ? e.accountInfo(conv.id) : null;
      const b = info && info.details && info.details.behaviors;
      if (!b || !((b.day && b.day.fix) || (b.week && b.week.fix))) throw new Error('the fix was withdrawn');
      if (typeof send !== 'function') throw new Error('messages cannot be sent from here');
      for (const text of messages) {
        if (disposed) throw new Error('the page was closed');
        const r = await send(text);
        if (r && r.taken === false) throw new Error(String(r.reason || 'the conversation did not take a message'));
      }
    } catch (err) {
      log(`the usage fix was not fully sent: ${messageOf(err)}`);
      Promise.resolve(noticeTime.warning(vscode, FIX_UNSENT)).catch(() => {});
    }
  }

  /* ---------- the sign-in page ---------- */

  /* Whether the engine finds no sign-in for this conversation: its Account & usage part then links Sign in. */
  const accountNow = () => {
    const e = eng();
    let info = null;
    try { info = e && typeof e.accountInfo === 'function' ? e.accountInfo(conv.id) : null; } catch (_) { info = null; }
    return info && typeof info === 'object' ? info : null;
  };
  function signInMissing() {
    const info = accountNow();
    const links = info && Array.isArray(info.links) ? info.links : [];
    return links.some((l) => l && l.command === SIGN_IN);
  }
  /* A turn that ended for want of a sign-in before the process wrapper or the channels last changed (the engine's
     launchChangedAt, account.js) says nothing of the program started after it, as when a page that opens the
     conversation again replays its saved events. */
  function failedNow() {
    if (!signInFailed) return false;
    const info = accountNow();
    const changed = info && Number(info.launchChangedAt) > 0 ? Number(info.launchChangedAt) : 0;
    return !(signInFailedAt > 0 && changed > signInFailedAt);
  }
  /* The page's sign-in page over the conversation (media/claude-signin.js): shown while no sign-in is found, or after a
     turn the program ended for want of one, until a turn ends without that error or a sign-in is found. */
  let signInShown = false;
  /* Whether the page shown says the last turn failed for want of a sign-in: a page shown while none was found takes that
     line once a turn fails so. */
  let signInShownFailed = false;
  /* The way in the page shown offers alone ('claudeai' or 'console'), '' for all of them (forcedNow). */
  let signInShownForced = '';
  let signInFailed = false;
  let signInFailedAt = 0;
  /* The page's Cancel put the page away ('claudeSignInClose'): it is not shown again until a turn fails for want of a
     sign-in, as Claude Code's panel asks again after each such turn; it still hears that a sign-in was found. */
  let signInClosed = false;
  /* Whether the page shows its sign-in page now: one shown and not put away by its Cancel. onSignIn hears each change. */
  const signInUp = () => signInShown && !signInClosed;
  let signInUpSaid = false;
  function noteSignIn() {
    const on = signInUp();
    if (on === signInUpSaid) return;
    signInUpSaid = on;
    if (typeof onSignIn === 'function') { try { onSignIn(on); } catch (e) { log(`the sign-in page's change could not be told: ${messageOf(e)}`); } }
  }
  /* A sign-in started from the page runs in a terminal: the page says so until that terminal closes, and then hears
     whether one was found. `signInTerminals` are the terminals the sign-in opened; with none known, the account read
     again ends it, as it is when a sign-in's terminal closes (chat/index.js). */
  let signingIn = false;
  let signInTerminals = null;
  /* The command menu's Switch account showed the page, as Claude Code's panel shows its sign-in page over the session:
     until its Cancel, or until a sign-in from it ends with one found. */
  let signInAsked = false;
  /* The extension's environment with the variables set for Claude Code's own extension over it, as the panel reads
     them. */
  function accountVars() {
    try { return { ...env, ...officialEnv(vscode) }; } catch (_) { return env; }
  }
  /* Never while those variables leave signing in to something else (claude-account.js signInSkipped), as Claude Code's
     panel then shows no sign-in page; otherwise while Switch account asked for it, and never while the setting that
     turns the prompt off is on (claude-settings.js loginPromptOff), as the panel then never asks. A change of the
     process wrapper or of the channels clears a failed turn's part (launchAffected). */
  function signInWanted() {
    if (signInSkipped(accountVars())) return false;
    return signInAsked || (!loginPromptOff(vscode) && (failedNow() || signInMissing()));
  }
  /* The way in a forceLoginMethod of the managed settings leaves for this conversation (the engine's forcedLogin), as
     Claude Code's panel takes it: 'claudeai' or 'console', else ''. */
  function forcedNow() {
    const info = accountNow();
    const f = info && typeof info.forcedLogin === 'string' ? info.forcedLogin : '';
    return f === 'claudeai' || f === 'console' ? f : '';
  }
  const signInSays = (needed, failed, forced) => ({ type: 'claudeSignIn', needed, ...(failed ? { failed: true } : {}), ...(needed && forced ? { forced } : {}) });
  function paintSignIn() {
    drawSignIn();
    noteSignIn();
  }
  function drawSignIn() {
    const want = signInWanted();
    const failed = want && failedNow();
    const forced = want ? forcedNow() : '';
    if (want === signInShown && failed === signInShownFailed && forced === signInShownForced) return;
    signInShown = want;
    signInShownFailed = failed;
    signInShownForced = forced;
    if (signInClosed && want) return;
    signInClosed = false;
    say(signInSays(want, failed, forced));
  }
  /* A sign-in from the page's terminal ended: the page goes back to its ways in, unless a sign-in is found, which puts
     away the page Switch account showed. */
  function signInEnded() {
    if (!signingIn) return;
    signingIn = false;
    signInTerminals = null;
    if (signInAsked && !signInMissing()) signInAsked = false;
    paintSignIn();
    say({ type: 'claudeSignInState', state: 'idle' });
    /* The sign-in may expire at another time now. */
    if (pageUp) readSignInStatus(true);
  }
  function accountRead() {
    paintSignIn();
    if (pageUp && accountSeen !== null) {
      const now = accountNamed();
      if (now !== accountSeen) { accountSeen = now; readSignInStatus(true); }
    }
    if (signingIn && !(signInTerminals && signInTerminals.length)) signInEnded();
  }
  const terminalsNow = () => (vscode.window && Array.isArray(vscode.window.terminals) ? vscode.window.terminals.slice() : []);
  let terminalSub = null;
  try {
    if (vscode.window && typeof vscode.window.onDidCloseTerminal === 'function') {
      terminalSub = vscode.window.onDidCloseTerminal((t) => { if (!disposed && signInTerminals && signInTerminals.includes(t)) signInEnded(); });
    }
  } catch (_) { terminalSub = null; }
  let accountSub = null;
  let promptSub = null;
  function followAccount() {
    if (!promptSub && vscode.workspace && typeof vscode.workspace.onDidChangeConfiguration === 'function') {
      try {
        promptSub = vscode.workspace.onDidChangeConfiguration((ev) => {
          if (disposed || !ev || typeof ev.affectsConfiguration !== 'function') return;
          /* A turn that ended for want of a sign-in says nothing once the program is started otherwise. */
          const launch = launchAffected(ev);
          if (launch) signInFailed = false;
          const vars = ev.affectsConfiguration(`${OFFICIAL_ENV_SECTION}.${OFFICIAL_ENV_KEY}`);
          if (launch || vars || loginPromptAffected(ev)) paintSignIn();
          if (loginPromptAffected(ev) || vars) followRows();
        });
      } catch (_) { promptSub = null; }
    }
    const e = eng();
    if (accountSub || !e || typeof e.onDidChangeAccountInfo !== 'function') return;
    try { accountSub = e.onDidChangeAccountInfo(() => { if (!disposed) { accountRead(); followRows(); } }); } catch (_) { accountSub = null; }
  }
  /* The page's Claude.ai subscription signs in as Sign In to an Agent does; its Anthropic Console asks that command
     for Console's sign-in (`method`). The page hears whether a terminal opened for it ('claudeSignInState'): 'pending'
     while it runs there, 'idle' when none opened. */
  function signIn(method) {
    const channel = channelNow();
    const how = SIGN_IN_METHODS.includes(method) ? [channel || undefined, { method }] : channel ? [channel] : [];
    const before = new Set(terminalsNow());
    const opened = (ok) => {
      if (disposed) return;
      signingIn = ok === true;
      signInTerminals = signingIn ? terminalsNow().filter((t) => !before.has(t)) : null;
      say({ type: 'claudeSignInState', state: signingIn ? 'pending' : 'idle' });
    };
    Promise.resolve(vscode.commands.executeCommand(SIGN_IN, 'claude', ...how)).then(opened, (e) => { log(`signing in to Claude Code failed: ${messageOf(e)}`); opened(false); });
  }

  /* ---------- the command menu's Switch account and Sign out ---------- */

  /* Whether the menu lists them now: by the sign-in the engine reads for this conversation, the extension's
     environment with the variables set for Claude Code's own extension over it, and the setting that turns the
     prompt to sign in off. */
  function accountRows() {
    return accountActionsOffered({ method: signInMethod(), env: accountVars(), promptOff: loginPromptOff(vscode) });
  }
  /* The dialog Account and usage last filled (its seq). While it is open, the windows of each rate_limit_event fill it
     again; the page drops what comes for a dialog it has closed. */
  let usageSeq = 0;
  function followUsage() {
    if (!usageSeq) return;
    const seq = usageSeq;
    /* Once the engine's Account & usage has heard the same event (src/engines/claude/account.js). */
    setTimeout(() => {
      if (disposed || seq !== usageSeq) return;
      const e = eng();
      let info = null;
      try { info = e && typeof e.accountInfo === 'function' ? e.accountInfo(conv.id) : null; } catch (_) { info = null; }
      Promise.resolve(info).then((i) => {
        const details = i && typeof i === 'object' ? plainOf(i.details, USAGE_MAX) : undefined;
        if (details && !disposed && seq === usageSeq) say({ type: 'claudeDialog', kind: 'usage', seq, state: 'ready', again: true, data: details });
      }, () => {});
    }, 0);
  }
  /* The account that closed usage warnings are kept under (claude-limit-kept.js accountOf()): the email and
     organization the program names for this conversation on this computer, '' while it names no email. */
  function limitAccount() {
    const info = accountNow();
    const a = info && info.details && info.details.account && typeof info.details.account === 'object' ? info.details.account : null;
    const machine = vscode && vscode.env && typeof vscode.env.machineId === 'string' ? vscode.env.machineId : '';
    return a ? limitKept.accountOf(a.email, a.organization, machine) : '';
  }
  /* The usage warnings closed for that account whose window has not reset, or null with no account to keep them for. */
  function limitsClosed() {
    const account = limitAccount();
    if (!account) return null;
    try { return limitKept.closedFor(limitFile, account, Date.now()); } catch (_) { return []; }
  }
  /* The plan the engine says the account has for this conversation ('pro', 'max'...), or '' when it has not said. */
  function planNow() {
    const info = accountNow();
    const d = info && info.details && typeof info.details === 'object' ? info.details : null;
    const sub = d && typeof d.subscription === 'string' && d.subscription ? d.subscription : d && d.account && typeof d.account.subscriptionType === 'string' ? d.account.subscriptionType : '';
    return String(sub || '').toLowerCase().slice(0, 40);
  }
  /* How the engine says the program signs in for this conversation (the Account and usage dialog's signIn.method), or
     null while it says nothing. */
  function signInMethod() {
    const info = accountNow();
    const signedIn = info && info.details && info.details.signIn && typeof info.details.signIn === 'object' ? info.details.signIn : null;
    return signedIn && typeof signedIn.method === 'string' ? signedIn.method : null;
  }
  /* Which of the account's commands the page was last given, as rows and as unlisted ones, and whether /feedback came
     alone (accountKey), null before it asked: when that changes, it is given its commands again, the feedback part on
     a turn's start or end, when the program has said whether the organization refuses feedback. */
  let accountGiven = null;
  const accountKey = (rows = accountRows()) => `${rows}|${unlistedNow(rows).map((c) => c.name).join(',')}|${hidden('feedback')}`;
  function followRows() {
    if (accountGiven === null || accountKey() === accountGiven || typeof onCommands !== 'function') return;
    try { onCommands(); } catch (e) { log(`the page's commands could not be given again: ${messageOf(e)}`); }
  }
  /* Switch account, as Claude Code's panel shows its sign-in page over the session: the sign-in page with its Cancel,
     whose ways sign in as they do with no sign-in found. The sign-in replaces the account the program keeps; nothing
     is signed out first. */
  function switchAccount() {
    signInAsked = true;
    signInClosed = false;
    signInShown = false;
    paintSignIn();
  }
  /* Sign out: Log Out of Claude Code for this conversation's channel and folder, as the panel's runs its Logout. */
  function signOut() {
    const channel = channelNow();
    const cwd = typeof conv.cwd === 'string' && path.isAbsolute(conv.cwd) ? conv.cwd : '';
    Promise.resolve(vscode.commands.executeCommand(ACCOUNT_COMMANDS.logOut, { ...(channel ? { channel } : {}), ...(cwd ? { cwd } : {}) }))
      .catch((e) => log(`signing out of Claude failed: ${messageOf(e)}`));
  }

  /* ---------- Export session ---------- */

  /* The folder an export is opened in to be saved: the conversation's, else the window's first, else the home folder. */
  function exportFolder() {
    if (typeof conv.cwd === 'string' && path.isAbsolute(conv.cwd)) return conv.cwd;
    const f = vscode.workspace && Array.isArray(vscode.workspace.workspaceFolders) ? vscode.workspace.workspaceFolders.find((x) => x && x.uri && x.uri.scheme === 'file') : null;
    return f ? f.uri.fsPath : os.homedir();
  }
  /*
   * The export in an editor to be saved, as Claude Code's panel opens it: a new untitled document named `filename` in
   * the export's folder, " (2)", " (3)"… added while a file or another untitled document has that name, with `text` in
   * it; then VS Code's Save As, which offers that name.
   */
  async function openExport(text, filename) {
    const dir = exportFolder();
    const name = path.basename(String(filename || '').replace(/[\\/]+$/, '')).replace(/:/g, '') || EXPORT_NAME;
    const untitled = new Set((vscode.workspace.textDocuments || []).filter((d) => d && d.uri && d.uri.scheme === 'untitled').map((d) => d.uri.path));
    const taken = async (p) => untitled.has(p) || (await fs.promises.lstat(p).then(() => true, () => false));
    const { name: stem, ext } = path.parse(name);
    let target = path.resolve(dir, name);
    for (let n = 2; await taken(target); n++) target = path.resolve(dir, `${stem} (${n})${ext}`);
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.from({ scheme: 'untitled', path: target }));
    const edit = new vscode.WorkspaceEdit();
    edit.insert(doc.uri, new vscode.Position(0, 0), text);
    await vscode.workspace.applyEdit(edit);
    await vscode.window.showTextDocument(doc, { preview: false });
    Promise.resolve(vscode.commands.executeCommand('workbench.action.files.saveAs')).catch((e) => log(`Save As for the export failed: ${messageOf(e)}`));
  }
  /* The text of the page's Export session, the whole conversation: as Claude Code's panel has it, what the program's own
     export writes (the engine's exportConversation(), which starts the program first, and the name it offers); from a
     program that cannot write it, or for a conversation with no row yet, which starts none, the export made here from
     every turn of the conversation (media/claude-export.js exportText), the files it names relative to the
     conversation's folder and its replies after the mark this machine's terminal draws. { text, filename, partial },
     `partial` when the turns before some point could not be read. */
  async function exportWhole() {
    if (has('exportConversation') && hasRows()) {
      const r = await Promise.resolve().then(() => conv.exportConversation()).catch((e) => ({ error: messageOf(e) }));
      if (r && typeof r.text === 'string') return { text: r.text, filename: str(r.filename, 1000), partial: false };
      if (r && r.error) log(`Claude Code could not export the session, so it is written here: ${r.error}`);
    }
    const w = typeof wholeItems === 'function' ? await wholeItems() : { items: [], whole: false };
    const ex = require('../../media/claude-export.js');
    const cwd = typeof conv.cwd === 'string' ? conv.cwd : '';
    return { text: ex.exportText(w.items, { cwd, platform: process.platform }), filename: ex.defaultFilename(w.items), partial: w.whole !== true };
  }
  /* /export [name]: the page's Export session with the text of the whole conversation, or with a name saved at once. */
  function exportSession(words) {
    return exportWhole().then((x) => {
      if (!disposed) say({ type: 'claudeExportOpen', name: words, text: x.text, filename: x.filename, partial: x.partial });
      return true;
    }, (e) => {
      log(`the session's export failed: ${messageOf(e)}`);
      note(`Couldn’t export the session: ${messageOf(e)}`);
      return false;
    });
  }
  /* Copy to clipboard and Save to file of the page's Export session ('claudeExportCopy', 'claudeExportSave'), answered
     with 'claudeExportDone' { seq, op, ok, error }; /export <name> says in the conversation how its save went. */
  function exportOp(op, msg) {
    const seq = Number(msg.seq) || 0;
    const text = str(msg.text, EXPORT_MAX);
    const typed = op === 'save' && msg.typed === true;
    Promise.resolve().then(() => (op === 'copy' ? vscode.env.clipboard.writeText(text) : openExport(text, str(msg.filename, 1000))))
      .then(() => {
        if (typed) note(EXPORT_OPENED);
        if (!disposed) say({ type: 'claudeExportDone', seq, op, ok: true });
      }, (e) => {
        log(`the session's export (${op}) failed: ${messageOf(e)}`);
        if (typed) note(`Couldn’t export the session: ${messageOf(e)}`);
        if (!disposed) say({ type: 'claudeExportDone', seq, op, ok: false, error: { message: messageOf(e) } });
      });
  }

  /* The session's plan in the editor, as Claude Code's panel shows it: the plan's file with `inEditor`, else its text in a
     Markdown tab of its own. 'opened', 'none' when no plan was written, or 'unavailable'. */
  async function showPlan(inEditor) {
    if (!has('readPlan')) return 'unavailable';
    let p;
    try { p = await conv.readPlan(); } catch (_) { return 'unavailable'; }
    if (!p || !p.exists || !p.content) return 'none';
    try {
      if (inEditor && typeof p.path === 'string' && path.isAbsolute(p.path)) await vscode.window.showTextDocument(vscode.Uri.file(p.path), { preview: false });
      else if (!(await openPlanText(vscode, p.content))) return 'unavailable';
    } catch (_) { return 'unavailable'; }
    return 'opened';
  }
  /*
   * /plan [open|<description>], as Claude Code's panel runs it: outside plan mode it switches to plan mode, then sends the
   * description, or with none (or open) shows the plan there is; in plan mode it shows the plan, its file with `open`,
   * and says when none was written yet. In plan mode a description stays in the message box.
   */
  async function plan(words) {
    if (modeNow() !== 'plan') {
      try { await conv.setOption('mode', 'plan'); } catch (_) { note(words ? `Couldn't switch to plan mode; not sent: ${words}` : "Couldn't switch to plan mode"); return false; }
      if (words && words !== 'open' && words !== 'share') return passOn(words);
      await showPlan(words === 'open');
      return true;
    }
    const kept = /^(open|share)$/.test(words) ? words : '';
    const rest = words.slice(kept.length).trim();
    if (rest) say({ type: 'draft', text: rest });
    const shownNow = await showPlan(kept === 'open');
    if (shownNow === 'unavailable') note("Couldn't show the plan");
    else if (shownNow === 'none') note('Already in plan mode. No plan written yet.');
    return true;
  }
  /* /sandbox exclude <pattern>, as Claude Code's panel takes it: the pattern (one pair of quotes around it dropped) added
     to the excluded commands, and a line saying so; any other words go to the program as typed. */
  function sandboxWords(words) {
    const m = /^exclude\s+(\S[\s\S]*)$/.exec(words);
    const pattern = m ? m[1].trim().replace(/^["']|["']$/g, '').trim() : '';
    if (!pattern || !has('setSandboxSetting')) return passOn(`/sandbox ${words}`);
    Promise.resolve().then(() => conv.setSandboxSetting({ excludeCommand: pattern })).then((r) => {
      const what = `that "${pattern}" was added to the excluded commands`;
      note(r && UNCONFIRMED[r.unconfirmed] ? `${UNCONFIRMED[r.unconfirmed](what)}; check the Sandbox dialog`
        : r && r.pending ? `Added "${pattern}" to the excluded commands; this session has not picked the change up yet` : `Added "${pattern}" to the excluded commands`);
    }, (e) => note(`Couldn't exclude "${pattern}": ${messageOf(e)}`));
    return true;
  }

  /*
   * Saves a custom output style as Claude Code's panel's Build a custom style form does: `draft` { name, description,
   * instructions, keepCodingInstructions } as <name>.md in this folder's .claude/output-styles (`level` 'project') or in
   * the user's folder ('user'), a file there already kept unless `replace`; then the program reads the styles again.
   * Resolves to { kind: 'saved', filePath, availableStyles? } or { kind: 'exists' }.
   */
  async function createStyle(draft, level, replace) {
    const name = str(draft.name, 200).trim();
    const description = str(draft.description, 2000);
    if (styleNameProblem(name)) throw Object.assign(new Error('Invalid output style name'), { code: 'invalid' });
    if (description.includes('---')) throw Object.assign(new Error('Invalid output style description'), { code: 'invalid' });
    if (level !== 'project' && level !== 'user') throw Object.assign(new Error('Invalid output style level'), { code: 'invalid' });
    const cwd = typeof conv.cwd === 'string' ? conv.cwd : '';
    const dir = level === 'user' ? (await conv.outputStyles()).userDir : path.join(cwd, '.claude', 'output-styles');
    if (typeof dir !== 'string' || !path.isAbsolute(dir)) throw Object.assign(new Error("This folder's output styles folder is unknown."), { code: 'unavailable' });
    /* The project's folder for them may not lead outside the project. */
    const linked = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch (_) { return false; } };
    if (level === 'project' && (linked(path.join(cwd, '.claude')) || linked(dir))) throw new Error(STYLE_LINKED);
    fs.mkdirSync(dir, { recursive: true });
    if (level === 'project') {
      const inside = fs.realpathSync.native(dir);
      const root = fs.realpathSync.native(cwd);
      if (!(inside + path.sep).startsWith(root.endsWith(path.sep) ? root : root + path.sep) || linked(dir)) throw new Error(STYLE_LINKED);
    }
    const file = path.join(dir, `${name}.md`);
    const body = styleFile({ ...draft, name, description, instructions: str(draft.instructions, MEMORY_MAX) });
    if (replace) {
      /* Under a name with a leading dot and without .md while it is written, which no reader of the folder takes for a
         style. */
      writeAtomic(file, body, undefined, { tmp: (_, unique) => path.join(dir, `.${unique}.tmp`) });
    } else {
      try { fs.writeFileSync(file, body, { flag: 'wx' }); } catch (e) { if (e && e.code === 'EEXIST') return { kind: 'exists' }; throw e; }
    }
    let availableStyles;
    try { availableStyles = await conv.reloadOutputStyles(); } catch (e) { log(`Output style saved at ${file} but Claude Code could not read its styles again: ${messageOf(e)}`); }
    return { kind: 'saved', filePath: file, ...(Array.isArray(availableStyles) ? { availableStyles } : {}) };
  }

  Object.assign(self, {
    owns: (set) => set.owner === self,
    active,
    /* The slash commands this part adds to the page's own, each standing in for the program's of its name and aliases:
       Claude Code's are commands of its terminal. A `bare` one stands in only for the name typed alone. The account's
       commands the menu does not list now come `unlisted` (unlistedNow). */
    pageCommands: () => {
      const rows = accountRows();
      accountGiven = accountKey(rows);
      const give = (c) => ({ name: c.name, description: c.description, icon: c.icon, over: true,
        ...(c.aliases ? { aliases: c.aliases.slice() } : {}), ...(c.words && passesWords ? { args: true } : {}), ...(c.bare ? { bare: true } : {}),
        ...(c.filterOnly ? { filterOnly: true } : {}), ...(c.rowHiddenBy && hidden(c.rowHiddenBy) ? { slashOnly: true } : {}) });
      return [...shown(rows).map(give), ...unlistedNow(rows).map((c) => ({ ...give(c), unlisted: true }))];
    },
    /* /export too, which the page's Export session runs (media/claude-export.js). */
    runs: (name) => name === 'export' || !!named(name),
    /* Runs command `name` (or one of its aliases) with `text`, what was typed after it. */
    run(name, text) {
      const words = typeof text === 'string' ? text.trim() : '';
      /* /export opens the page's Export session; /export <name> saves under that name at once (exportWhole). */
      if (name === 'export') return exportSession(words);
      const c = named(name);
      if (!c) return undefined;
      if (c.kind === 'plan') return plan(words);
      /* A new claude in the panel's terminal, in this conversation's folder and channel: not this session. */
      if (c.kind === 'terminal') {
        const channel = channelNow();
        Promise.resolve(vscode.commands.executeCommand(TERMINAL, { cwd: typeof conv.cwd === 'string' ? conv.cwd : '', ...(channel ? { channel } : {}), location: 'bottom' }))
          .catch((e) => log(`opening Claude Code in a terminal failed: ${messageOf(e)}`));
        return true;
      }
      if (c.kind === 'sandbox' && words) return sandboxWords(words);
      /* /plugin install …: the Plugins dialog at that plugin; other words go to the program. */
      if (c.kind === 'plugins' && words) {
        const install = pluginInstallOf(words);
        if (!install) return passOn(`/${name} ${words}`);
        say({ type: 'claudeOpenDialog', kind: 'plugins', install });
        return true;
      }
      /* /feedback [report] and Report a problem open the feedback box with the words typed after it, and its words and
         button; while the program refuses reports, or has said nothing of what it does with one, they say so in a
         notification, as Claude Code's panel does. Before the program has answered at all the box opens, as the panel's
         does, and the report waits for the answer (feedback.js submitFeedback). */
      if (c.kind === 'feedback') {
        const f = read('feedback');
        if (f && typeof f === 'object' && f.offered !== true) {
          Promise.resolve(noticeTime.info(vscode, String(f.offNotice || 'Feedback is turned off.').slice(0, MAX_ERROR))).catch(() => {});
          return true;
        }
        say({ type: 'claudeOpenDialog', kind: 'feedback', report: words, feedback: f });
        return true;
      }
      if (c.bare && words) return passOn(`/${name} ${words}`);
      /* Typed in full where the menu does not list it: said in the page's note under the message box, not sent to the
         program. */
      if (c.account && !accountRows()) { note(`/${c.name} ${UNAVAILABLE}`); return true; }
      if (c.kind === 'login') { switchAccount(); return true; }
      if (c.kind === 'logout') { signOut(); return true; }
      say({ type: 'claudeOpenDialog', kind: c.kind, ...(c.page ? { page: c.page } : {}) });
      return true;
    },
    onEvent(ev) {
      if (!ev || typeof ev.type !== 'string' || disposed) return;
      if (ev.type === 'sessionChanges') {
        say({ type: 'claudeChanges', ...totals(ev) });
        const mine = sets.filter((x) => x.owner === self && !x.stale);
        for (const x of mine) x.stale = true;
        if (mine.length) publishTabs(vscode);
      }
      else if (ev.type === 'promptCache') {
        const { type, ...record } = ev;
        say({ type: 'claudeCache', record });
      }
      /* The program says prompt caching is off, or a new program no longer does: the warning over the message box. */
      else if (ev.type === 'promptCachingOff') say(cachingOffSays(ev));
      /* A result says when the sign-in expires: the warning in its last 3 days. */
      else if (ev.type === 'signInExpiry') { resultExpiresAt = typeof ev.at === 'string' ? ev.at : ''; postExpiry(); }
      else if (ev.type === 'heldMessage') {
        const { type, ...held } = ev;
        say({ type: 'claudeHeld', held });
      }
      else if (ev.type === 'alwaysDeliver') {
        const { type, ...always } = ev;
        say({ type: 'claudeAlwaysDeliver', ...always });
      }
      /* The program's sign-in command, for the box over the message box (media/claude-banners.js). */
      else if (ev.type === 'authStatus') {
        const { type, ...status } = ev;
        say({ type: 'claudeAuth', status });
      }
      /* A usage window of the plan that the program warns of, for the banner over the message box. As in Claude Code's
         panel, there is no banner when the program signs in through a cloud provider (CLOUD_SIGN_INS).
         The banner gets the warnings closed for the account in any conversation (`closed`, absent when there is no
         account to keep them for), and an Account and usage dialog open on the conversation follows the windows. */
      else if (ev.type === 'rateLimit') {
        const method = signInMethod();
        if (!CLOUD_SIGN_INS.has(method)) {
          const closed = limitsClosed();
          say({ type: 'claudeLimit', info: plainOf(ev.info, RESULT_MAX) || null, windows: plainOf(ev.windows, RESULT_MAX) || null, signIn: method || '', plan: planNow(),
            ...(typeof ev.busy === 'boolean' ? { busy: ev.busy } : {}), ...(closed ? { closed } : {}) });
        }
        if (ev.windows) followUsage();
      }
      /* The model refused and the program answers on a fallback model: the band over the message box. */
      else if (ev.type === 'refusalFallback') {
        const w = ev.words && typeof ev.words === 'object' ? ev.words : null;
        if (w && typeof w.headline === 'string' && w.headline) say({ type: 'claudeRefusal', id: String(ev.id || ev.at || ''), headline: w.headline, why: String(w.why || '') });
      }
      /* What Claude Code's panel shows in a notification (conversation.js `notify`). */
      else if (ev.type === 'notify') notify(vscode, ev);
      /* A turn the program ended for want of a sign-in shows the sign-in page, again after its Cancel; one that ends
         otherwise takes it away. Before the chat page is up only the last turn's outcome is kept: ready() draws the
         sign-in page from it once, so a long history's replay does not read the settings and the account for each turn.
         */
      if (ev.type === 'turnEnd') {
        signInFailed = ev.reason === 'error' && !!ev.error && ev.error.kind === 'auth';
        signInFailedAt = signInFailed && Number(ev.at) > 0 ? Number(ev.at) : 0;
        if (signInFailed && signInClosed) { signInClosed = false; signInShown = false; }
        if (pageUp) paintSignIn();
      }
      if (pageUp && (ev.type === 'options' || ev.type === 'turnEnd' || ev.type === 'turnStart' || ev.type === 'usage')) postAuto(false);
      if (ev.type === 'turnStart' || ev.type === 'turnEnd') followRows();
      /* The conversation runs a program started since the page last heard ('claudeProgram'), so that the page forgets
         what it kept for the one before, as Claude Code's panel clears its session's need to restart as it starts a
         program anew. */
      if (pageUp && has('programRun')) {
        const run = read('programRun');
        if (typeof run === 'number' && run !== lastRun) {
          const was = lastRun;
          lastRun = run;
          if (typeof was === 'number') say({ type: 'claudeProgram' });
        }
      }
    },
    /* True for a message of this part's, which it takes. */
    onMessage(msg) {
      if (!msg || typeof msg.type !== 'string' || disposed) return false;
      if (msg.type === 'claudeReady') { ready(); return true; }
      if (msg.type === 'claudeSignIn') { signIn(typeof msg.method === 'string' ? msg.method : ''); return true; }
      if (msg.type === 'claudeSignInClose') {
        const asked = signInAsked;
        signInAsked = false;
        signInClosed = true;
        if (asked) paintSignIn();
        noteSignIn();
        return true;
      }
      if (msg.type === 'claudeExportCopy') { exportOp('copy', msg); return true; }
      if (msg.type === 'claudeExportSave') { exportOp('save', msg); return true; }
      if (msg.type === 'claudeOpenUserSettings') {
        openUserSettings().catch((e) => say({ type: 'note', text: `Claude Code's user settings file could not be opened: ${messageOf(e)}` }));
        return true;
      }
      if (msg.type === 'claudeReview') { review().catch((e) => log(`opening the session's changes failed: ${messageOf(e)}`)); return true; }
      if (msg.type === 'claudeDialog') {
        const kind = String(msg.kind || '');
        if (FILLED.includes(kind)) fill(kind, Number(msg.seq) || 0, msg.again === true, { start: msg.start !== false, page: msg.page === 'mcp' ? 'mcp' : '' });
        return true;
      }
      /* Account and usage's Fix pressed: its messages, as many and as long as the engine keeps of a fix. */
      if (msg.type === 'claudeUsageFix') {
        const { FIX_MESSAGES, FIX_TEXT } = engineAccount();
        const messages = (Array.isArray(msg.messages) ? msg.messages : []).filter((m) => typeof m === 'string' && m.trim()).slice(0, FIX_MESSAGES).map((m) => m.slice(0, FIX_TEXT));
        if (messages.length) usageFix(messages);
        return true;
      }
      if (msg.type === 'claudeAutoAnswer') {
        const choice = ['accept', 'decline', 'later'].includes(msg.choice) ? msg.choice : '';
        if (!choice || !has('answerAutoDefault')) return true;
        Promise.resolve().then(() => conv.answerAutoDefault(choice)).catch((e) => say({ type: 'note', text: `Auto mode could not be set as the default: ${messageOf(e)}` }))
          .then(() => { const { key, msg: m } = autoNow(); lastAuto = key; say({ ...m, answered: true }); });
        return true;
      }
      /* The page closed a usage warning. It stays closed for the account, and the next usage event of every
         conversation tells its page so (`closed`). */
      if (msg.type === 'claudeLimitClosed') {
        const account = limitAccount();
        const key = typeof msg.key === 'string' ? msg.key.slice(0, 80) : '';
        if (account && limitKept.KEY.test(key)) {
          try { limitKept.close(limitFile, account, key); } catch (e) { log(`the closed usage warning could not be kept: ${messageOf(e)}`); }
        }
        return true;
      }
      /* The user took the usage banner's offer to ask the organization's admin for more usage. */
      if (msg.type === 'claudeLimitAsk') {
        if (has('requestAdminLimitIncrease')) Promise.resolve().then(() => conv.requestAdminLimitIncrease()).catch((e) => log(`asking the admin for more usage failed: ${messageOf(e)}`));
        return true;
      }
      /* Sign in again on the warning that the sign-in expires: the sign-in page, as Switch account shows it. */
      if (msg.type === 'claudeSignInAgain') { switchAccount(); return true; }
      /* The page's Don't show again on the warning that prompt caching is off: kept closed on this computer. */
      if (msg.type === 'claudeCachingOffClosed') {
        if (noticeKept.TAGS.includes(msg.tag)) {
          try { noticeKept.close(msg.tag, noticeFile); } catch (e) { log(`the closed prompt caching warning could not be kept: ${messageOf(e)}`); }
        }
        return true;
      }
      /* The page closed one of its auto mode lines: kept closed for this user, for the pages that open later. */
      if (msg.type === 'claudeAutoNoticeClosed') {
        if (modeLineKept.KINDS.includes(msg.kind)) {
          try { modeLineKept.close(msg.kind, modeLineFile); } catch (e) { log(`the closed auto mode line could not be kept: ${messageOf(e)}`); }
        }
        return true;
      }
      if (msg.type === 'claudeOp') {
        const kind = CHANGES.includes(msg.kind) ? msg.kind : '';
        const seq = Number(msg.seq) || 0;
        const done = (fields) => { if (!disposed) say({ type: 'claudeOpDone', seq, kind, ...fields }); };
        Promise.resolve().then(() => change(kind, msg)).then((data) => done({ ok: true, data: data === undefined ? null : data }),
          (err) => { log(`a Claude Code dialog's ${kind || 'change'} failed: ${messageOf(err)}`); done({ ok: false, error: errorFor(err) }); });
        return true;
      }
      /* A dialog card answered with one of its choices, or a closable one closed with none (''); an MCP form's accept
         brings the form's `content`. */
      if (msg.type === 'claudeRespondDialog') {
        const id = typeof msg.requestId === 'string' ? msg.requestId.slice(0, 200) : '';
        const choice = typeof msg.choice === 'string' ? msg.choice.slice(0, 40) : '';
        const content = plainOf(msg.content, RESULT_MAX);
        if (id && has('respondDialog')) Promise.resolve().then(() => conv.respondDialog(id, choice, content)).catch((e) => log(`answering a dialog failed: ${messageOf(e)}`));
        return true;
      }
      /* A held message answered: deliver, drop, always-in-session or always-on-computer, the last two with `confirmed`,
         the holds the user accepted the confirmations for; answered with the engine's { result, line } or, before the
         confirmations, { result: 'confirm', confirm, holds }. */
      if (msg.type === 'claudeAnswerHeld') {
        const confirmed = Array.isArray(msg.confirmed) ? msg.confirmed.filter((x) => typeof x === 'string').slice(0, 100).map((x) => x.slice(0, 200)) : null;
        answerWith('claudeAnswerHeldDone', Number(msg.seq) || 0, () => answerHeld(str(msg.holdId, 200), str(msg.choice, 40), confirmed));
        return true;
      }
      /* "Always deliver" turned off for this session. */
      if (msg.type === 'claudeStopAlwaysDeliver') {
        answerWith('claudeStopAlwaysDeliverDone', Number(msg.seq) || 0, () => { own('stopAlwaysDeliver'); return conv.stopAlwaysDeliver(); });
        return true;
      }
      /* "Switch to bypass permissions?" answered with one of its choices' ids: { outcome, line }. The two that switch back
         to Bypass permissions ask its warning first, and are Stay when it is cancelled. */
      if (msg.type === 'claudeBypassSwitch') {
        const answer = str(msg.answer, 40);
        answerWith('claudeBypassSwitchDone', Number(msg.seq) || 0, async () => {
          own('answerBypassSwitch');
          if (answer !== 'bypass_now' && answer !== 'bypass_always') return conv.answerBypassSwitch(answer);
          if (!(await askBypass(vscode)) || disposed) return conv.answerBypassSwitch('stay');
          return conv.answerBypassSwitch(answer, { confirmed: true });
        });
        return true;
      }
      return false;
    },
    review,
    opened: () => opened,
    signInUp,
    dispose() {
      if (disposed) return;
      disposed = true;
      instances.delete(self);
      for (let i = sets.length - 1; i >= 0; i--) if (sets[i].owner === self) { for (const u of sets[i].uris) docs.delete(u); sets.splice(i, 1); }
      publishTabs(vscode);
      if (accountSub && typeof accountSub.dispose === 'function') { try { accountSub.dispose(); } catch (_) { /* gone */ } }
      if (promptSub && typeof promptSub.dispose === 'function') { try { promptSub.dispose(); } catch (_) { /* gone */ } }
      if (terminalSub && typeof terminalSub.dispose === 'function') { try { terminalSub.dispose(); } catch (_) { /* gone */ } }
      release();
    },
  });
  return self;
}

/* Show Latest Changes on a changes tab (its multi-diff source `uri`): the changes of the conversation that opened it,
   counted again, in its place. False when no open page opened it. */
function refreshTab(uri) {
  const key = uri ? String(uri) : '';
  const set = sets.find((s) => s.source === key);
  const owner = set && [...instances].find((x) => x.owns(set));
  if (!owner) return false;
  owner.review(set).catch(() => {});
  return true;
}
/* Review Session Changes: the changes of the Claude Code conversation in front, else of the one open alone. */
function reviewActive(vscode) {
  const list = [...instances];
  const pick = list.find((x) => { try { return x.active(); } catch (_) { return false; } }) || (list.length === 1 ? list[0] : null);
  if (!pick) {
    Promise.resolve(noticeTime.info(vscode, 'No open Claude Code session to review. Open one first.')).catch(() => {});
    return false;
  }
  pick.review().catch(() => {});
  return true;
}

/* Tells the Claude Code engine which dialog kinds the pages draw (setUserDialogs) and that they show the messages
   programs hold from other sessions (showHeldMessages), so that the programs put those to the user. */
function tellEngine(e, log) {
  if (!e) return;
  if (typeof e.setUserDialogs === 'function') Promise.resolve().then(() => e.setUserDialogs(DIALOG_KINDS.slice())).catch((err) => log(`the dialog kinds could not be given to Claude Code: ${messageOf(err)}`));
  if (typeof e.showHeldMessages === 'function') Promise.resolve().then(() => e.showHeldMessages(true)).catch((err) => log(`Claude Code could not be told that the page shows held messages: ${messageOf(err)}`));
}

/*
 * Tells the Claude Code engine, when the window starts, which dialog kinds its pages draw and that they show held
 * messages (tellEngine), so that the programs started after it put those cards to the user. The engine may not be there yet, or run in a
 * conversation host that has not said which calls it takes: then it is tried again every `retryMs`, `tries` times.
 * Returns { dispose() }.
 */
function announceDialogs({ engine, log = () => {}, retryMs = 2000, tries = 30 }) {
  let timer = null;
  let disposed = false;
  const attempt = (left) => {
    if (disposed) return;
    let e = null;
    try { e = engine(); } catch (_) { e = null; }
    if (e && typeof e.setUserDialogs === 'function') {
      tellEngine(e, log);
      return;
    }
    if (left <= 0) return;
    timer = setTimeout(() => attempt(left - 1), retryMs);
    if (timer.unref) timer.unref();
  };
  attempt(tries);
  return { dispose() { disposed = true; clearTimeout(timer); } };
}

/* What Show MCP Servers writes for conversation `conv` titled `title`: its program's MCP servers with their states, as the
   page's Status dialog words them (statusSections). mcpStatus does not start the program; when it gives none, statusInfo
   reads them as /status does, starting the program if it is not running. */
async function mcpText(conv, { title = '', now = Date.now() } = {}) {
  const head = `Claude Code MCP servers${title ? ` (${title})` : ''}, ${new Date(now).toLocaleString()}`;
  const has = (name) => !!conv && typeof conv[name] === 'function';
  if (!has('mcpStatus') && !has('statusInfo')) return `${head}\n\nClaude Code has not started in this window.`;
  const read = async (name) => { try { return await conv[name](); } catch (e) { return { error: String((e && e.message) || e) }; } };
  let r = has('mcpStatus') ? await read('mcpStatus') : null;
  const servers = (x) => (x && !x.error && Array.isArray(x.mcpServers) ? x.mcpServers : null);
  if ((!servers(r) || !servers(r).length) && has('statusInfo')) r = await read('statusInfo');
  if (!servers(r)) return `Claude Code could not list its MCP servers: ${String((r && r.error) || 'Claude Code gave nothing.')}`;
  const section = page.statusSections({ mcpServers: servers(r) }).find((x) => x.title === 'MCP servers');
  const rows = section ? section.rows.map((x) => `  ${x.label}  ${x.value}`) : [];
  return [head, '', ...(rows.length ? rows : ['  (none)']), '', 'Add a server with `claude mcp add` in a terminal, or in the project\'s .mcp.json.'].join('\n');
}

module.exports = { createClaudeExtras, pluginInstallOf, notify, CLOUD_SIGN_INS, mcpText, announceDialogs, refreshTab, reviewActive, changesTitle, skippedLine, styleNameProblem, styleFile, showFolder, fileManagerCommand, userSettingsFile, CHANGES_SCHEME, CHANGES_LIST_SCHEME, CHANGES_TABS_KEY, OLD_TABS_KEY, DIALOG_KINDS, COMMANDS };
