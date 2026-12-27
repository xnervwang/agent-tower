// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude engine's ctx.claudeSettings() (src/engines/claude/follow.js, index.js, conversation.js), read anew on each
 * call:
 *
 *   detachedEndNotices   whether a conversation is told, in a turn of its own, when a command it left running
 *                        detached stops or a `claude --bg` session it started has news (src/engines/claude/notices.js).
 *                        That starts a turn nobody asked for, so it is off in Restricted Mode. Otherwise the token mode
 *                        decides (../src/token-mode.js): outside Custom its table, and in Custom
 *                        agentTower.chat.claude.detachedEndNotices, on until it is turned off
 *   initialPermissionMode  the mode a new conversation starts in, as Claude Code's own claudeCode.initialPermissionMode
 *                        has it: agentTower.chat.claude.initialPermissionMode, and while that is '' (last used) the mode
 *                        picked last in a Claude Code conversation in any window, Plan and Bypass permissions aside,
 *                        kept in VS Code's global storage (noteChoice); '' when none was
 *   thinkingLevel        'off' when Thinking was last turned off in a Claude Code conversation in any window, else
 *                        'default_on'; like Claude Code's panel, it is kept in VS Code's global storage (noteChoice)
 *   windowName           the window's workspace name, '' for none: the notice of the background work that stopped when
 *                        another window took a conversation over names the window it ran in (src/engines/claude/notices.js)
 *   promptSuggestions    agentTower.chat.promptSuggestions: false has the program make no prompt suggestions
 *   extensionPath        the folder of Claude Code's VS Code extension as this window runs it, '' without one: the
 *                        engine starts the program inside it first (src/engines/claude/launch.js givenExtension), which
 *                        is in none of the home folder's extension folders when VS Code was started with
 *                        --extensions-dir or is a portable one
 *   processWrapper       agentTower.chat.claude.processWrapper, else Claude Code's own claudeCode.claudeProcessWrapper,
 *                        '' for none (processWrapper()): the engine starts a channel that names no program through it,
 *                        with the program inside the extension as its first argument, as Claude Code's panel does
 *                        (launch.js withProcessWrapper)
 *   processWrapperSetting  the setting processWrapper comes from, '' for none, for what names it
 *   disableLoginPrompt   agentTower.chat.claude.disableLoginPrompt, else Claude Code's own claudeCode.disableLoginPrompt
 *                        (loginPromptOff()): true has no card ask to sign in, for those signed in another way, such as
 *                        through a cloud provider
 *   newModel, newEffort  agentTower.chat.claudeNewConversationModel and claudeNewConversationEffort (new-settings.js),
 *                        '' for the last one used: the model and effort of new conversations (src/engines/start-choice.js);
 *                        while one is set, a pick in a conversation leaves that one of Claude Code's user settings alone
 *
 * Agent Tower declares the two settings of its own rather than Claude Code's names: VS Code keeps only the first
 * extension's declaration of a setting and drops any other's, so whichever of the two extensions registered first would
 * decide the setting's scope and its entry in the Settings editor. Claude Code's settings are still read, so that a user
 * who set them there, and may have removed that extension since, needs to set nothing again.
 *
 * The choices are kept in `memo` (the extension's globalState), as Claude Code keeps them in its own; without one they
 * are left out. onDidChangeSettings(vscode, fn) calls fn when any of these may have changed: a setting, the token mode,
 * the workspace being trusted, a choice noted, or an extension installed or removed. The conversation host keeps the
 * values of the window's latest configure, which the window sends again then (src/agent-host/remote.js).
 */
const brand = require('../brand');
const tokenMode = require('../../../src/token-mode');
const { EXTENSION_ID } = require('../../../src/engines/claude/launch');
const newSettings = require('./new-settings');

const KEYS = Object.freeze({
  detachedEndNotices: `${brand.prefix}.claude.detachedEndNotices`,
  initialPermissionMode: `${brand.prefix}.claude.initialPermissionMode`,
  promptSuggestions: `${brand.prefix}.promptSuggestions`,
  processWrapper: `${brand.prefix}.claude.processWrapper`,
  disableLoginPrompt: `${brand.prefix}.claude.disableLoginPrompt`,
});
/* Claude Code's own settings that change how its program is started and signed in, read as its extension reads them. */
const OFFICIAL = Object.freeze({ section: 'claudeCode', wrapper: 'claudeProcessWrapper', noLoginPrompt: 'disableLoginPrompt' });
/* Where the choices are kept in the memo. */
const MEMO = Object.freeze({ thinkingLevel: 'claude.thinkingLevel', lastMode: 'claude.lastPermissionMode' });
/* The values of the initial permission mode setting, '' being the mode used last. */
const INITIAL_MODES = Object.freeze(['', 'manual', 'acceptEdits', 'plan', 'bypassPermissions', 'default']);
/* The modes a conversation's choice is remembered for as the one used last. */
const KEPT_MODES = Object.freeze(['default', 'acceptEdits', 'auto']);

/* The folder of Claude Code's extension as VS Code runs it in this window, or ''. */
function extensionPath(vscode) {
  try {
    const ext = vscode.extensions && typeof vscode.extensions.getExtension === 'function' ? vscode.extensions.getExtension(EXTENSION_ID) : null;
    return ext && typeof ext.extensionPath === 'string' ? ext.extensionPath : '';
  } catch (_) { return ''; }
}

/* Whether the window is a remote one (Remote - SSH, WSL, a dev container); true when it cannot say. */
function remoteWindow(vscode) {
  try { return !!(vscode.env && vscode.env.remoteName); } catch (_) { return true; }
}

/*
 * Whether Claude Code's own machine settings (claudeCode.claudeProcessWrapper, claudeCode.environmentVariables) are read
 * here: while Claude Code's extension is in this window, whose declaration makes them machine settings, or in a window
 * that is not remote. A remote window keeps a value from the local machine's user settings of any setting not declared
 * machine-scoped, so there it would be the other machine's.
 */
const officialMachineSettings = (vscode) => !!extensionPath(vscode) || !remoteWindow(vscode);

/* The trimmed text setting `name` of `section` holds in the user's or the remote machine's settings, or ''. */
function userText(vscode, section, name) {
  try {
    const i = vscode.workspace.getConfiguration(section).inspect(name);
    const v = i ? i.globalValue : undefined;
    return typeof v === 'string' ? v.trim() : '';
  } catch (_) { return ''; }
}

/*
 * The process wrapper and the setting it comes from, as { value, setting }, both '' for none: agentTower.chat.claude.
 * processWrapper when it is set, else claudeCode.claudeProcessWrapper. Only the user's and the remote machine's values
 * count, as for a machine setting: a workspace's settings do not choose a program to run. Claude Code's setting is read
 * only where its value is sure to be this machine's (officialMachineSettings()).
 */
function processWrapperFrom(vscode) {
  const own = userText(vscode, brand.prefix, 'claude.processWrapper');
  if (own) return { value: own, setting: KEYS.processWrapper };
  if (!officialMachineSettings(vscode)) return { value: '', setting: '' };
  const theirs = userText(vscode, OFFICIAL.section, OFFICIAL.wrapper);
  return theirs ? { value: theirs, setting: `${OFFICIAL.section}.${OFFICIAL.wrapper}` } : { value: '', setting: '' };
}

/* processWrapperFrom()'s value: the program a channel that names none starts instead, or ''. */
const processWrapper = (vscode) => processWrapperFrom(vscode).value;

/*
 * Whether configuration change `e` may change how the program of a conversation starts and so signs in: the process
 * wrapper, either setting of it, or the channels. A turn that ended for want of a sign-in says nothing of a program
 * started after it.
 */
function launchAffected(e) {
  if (!e || typeof e.affectsConfiguration !== 'function') return false;
  return e.affectsConfiguration(KEYS.processWrapper) || e.affectsConfiguration(`${OFFICIAL.section}.${OFFICIAL.wrapper}`)
    || e.affectsConfiguration(`${brand.prefix}.claude.channels`);
}

/*
 * Whether no card asks to sign in: agentTower.chat.claude.disableLoginPrompt where the user, the workspace or a folder
 * set it, else claudeCode.disableLoginPrompt, which is read whether or not Claude Code's extension is in this window.
 */
function loginPromptOff(vscode) {
  try {
    const own = vscode.workspace.getConfiguration(brand.prefix);
    const i = typeof own.inspect === 'function' ? own.inspect('claude.disableLoginPrompt') : undefined;
    if (i && [i.globalValue, i.workspaceValue, i.workspaceFolderValue].some((v) => v !== undefined)) return own.get('claude.disableLoginPrompt', false) === true;
  } catch (_) { /* Claude Code's setting then */ }
  try { return vscode.workspace.getConfiguration(OFFICIAL.section).get(OFFICIAL.noLoginPrompt, false) === true; } catch (_) { return false; }
}

/* Whether configuration change `e` may change loginPromptOff(). */
function loginPromptAffected(e) {
  if (!e || typeof e.affectsConfiguration !== 'function') return false;
  return e.affectsConfiguration(KEYS.disableLoginPrompt) || e.affectsConfiguration(`${OFFICIAL.section}.${OFFICIAL.noLoginPrompt}`);
}

function claudeSettings(vscode, memo) {
  const trusted = vscode.workspace.isTrusted !== false;
  const config = vscode.workspace.getConfiguration(brand.prefix);
  const asked = String(config.get('claude.initialPermissionMode', '') || '');
  const last = memo && typeof memo.get === 'function' ? String(memo.get(MEMO.lastMode) || '') : '';
  const initial = INITIAL_MODES.includes(asked) && asked ? asked : KEPT_MODES.includes(last) ? last : '';
  const off = memo && typeof memo.get === 'function' && memo.get(MEMO.thinkingLevel) === 'off';
  const wrapper = processWrapperFrom(vscode);
  return {
    detachedEndNotices: trusted && tokenMode.effective(vscode, KEYS.detachedEndNotices) !== false,
    initialPermissionMode: initial,
    thinkingLevel: off ? 'off' : 'default_on',
    windowName: String(vscode.workspace.name || ''),
    promptSuggestions: config.get('promptSuggestions', true) !== false,
    extensionPath: extensionPath(vscode),
    processWrapper: wrapper.value,
    processWrapperSetting: wrapper.setting,
    disableLoginPrompt: loginPromptOff(vscode),
    ...newSettings.newSettings(vscode, 'claude'),
  };
}

/* Whether a configuration change `e` may change what claudeSettings() gives. */
function affects(e) {
  if (!e || typeof e.affectsConfiguration !== 'function') return false;
  return Object.values(KEYS).some((k) => e.affectsConfiguration(k)) || e.affectsConfiguration(tokenMode.SETTING) || newSettings.affects(e, 'claude')
    || e.affectsConfiguration(`${OFFICIAL.section}.${OFFICIAL.wrapper}`) || e.affectsConfiguration(`${OFFICIAL.section}.${OFFICIAL.noLoginPrompt}`);
}

/* Those told when a choice is noted. */
const noted = new Set();

function onDidChangeSettings(vscode, fn) {
  const subs = [vscode.workspace.onDidChangeConfiguration((e) => { if (affects(e)) fn(); })];
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') subs.push(vscode.workspace.onDidGrantWorkspaceTrust(() => fn()));
  if (vscode.extensions && typeof vscode.extensions.onDidChange === 'function') subs.push(vscode.extensions.onDidChange(() => fn()));
  noted.add(fn);
  subs.push({ dispose: () => noted.delete(fn) });
  return { dispose: () => { for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } } } };
}

/* The latest permission mode noted in each memo, { mode, cycle, before }: `cycle` the start of the run of Shift+Tab
   presses it was reached in (undefined for a mode picked otherwise), `before` the mode used last before that run. */
const switches = new WeakMap();

/*
 * Keeps in `memo` what option `id` of a Claude Code conversation was set to, when it is one claudeSettings() gives new
 * conversations: Thinking, and the permission mode as the one used last. Of the modes, as Claude Code keeps them, Manual,
 * Accept edits and Auto are kept; Plan and Bypass permissions are not and leave the one used last as it was, except
 * when Shift+Tab reaches one of them in the run of presses that went through a kept mode on the way (o.cycle, the
 * run's start: media/claude-mode-picks.js), which puts back the one used last before the run, so that Accept edits
 * passed over on the way to Plan is not what the next conversation starts in. Resolves with whether anything changed.
 */
async function noteChoice(memo, id, value, o = {}) {
  if (!memo || typeof memo.update !== 'function') return false;
  let key = '', next;
  if (id === 'thinking' && (value === 'on' || value === 'off')) { key = MEMO.thinkingLevel; next = value === 'off' ? 'off' : 'default_on'; }
  else if (id === 'mode' && typeof value === 'string' && value) {
    const now = memo.get(MEMO.lastMode) || undefined;
    const cycle = o && typeof o.cycle === 'number' ? o.cycle : undefined;
    const last = switches.get(memo);
    const before = cycle !== undefined && last && last.cycle === cycle && last.mode === now ? last.before : now;
    switches.set(memo, { mode: value, cycle, before });
    key = MEMO.lastMode;
    next = KEPT_MODES.includes(value) ? value : before;
    if (!next && !now) return false;
  }
  if (!key || memo.get(key) === next) return false;
  await memo.update(key, next);
  for (const fn of [...noted]) { try { fn(); } catch (_) { /* the listener's own */ } }
  return true;
}

module.exports = { claudeSettings, onDidChangeSettings, noteChoice, affects, extensionPath, officialMachineSettings, processWrapper, processWrapperFrom, loginPromptOff,
  launchAffected, loginPromptAffected, KEYS, OFFICIAL, MEMO, INITIAL_MODES, KEPT_MODES };
