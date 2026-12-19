// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Claude Code's own panel shows in its Status, Sandbox, Skills and Plugins dialogs and its auto mode cards, as the
 * program gives it over stream-json. The program draws no dialog of its own there (/status and the like answer that
 * they are not available), so the panel asks for what fills them:
 *
 *   status        the get_status control request: sections of rows (Version, Session ID, cwd, API provider, AWS
 *                 region, Model, Setting sources, Managed settings, Organization policy, Auto mode server), with the
 *                 MCP servers of mcp_status and the settings files' errors that get_settings names
 *   sandbox       get_sandbox_dialog: whether the sandbox is supported and on, its mode, whether commands may run
 *                 outside it, the commands left out of it, and its file and network restrictions
 *   skills        get_skills_dialog: each skill with its source (user, project, plugin, ...), its size in tokens and
 *                 whether it is on, and what locks it (a plugin's skills are on while the plugin is)
 *   plugins       not the program's process but its command line: `plugin list --json` (with --available the
 *                 marketplaces' plugins not installed) and `plugin marketplace list --json`; its writes are in
 *                 plugin-ops.js
 *   auto mode     the answer to initialize: whether to offer auto mode as the default permission mode
 *                 (auto_default_nudge, the mode the user is in now), whether the user has seen that auto mode is the
 *                 default (auto_default_notice_seen), whether the program fell back to auto mode as the default
 *                 (permission_mode_from_default_fallback), and an offer to use auto mode instead of bypassing
 *                 permissions (bypass_auto_offer); and whether the settings or the model rule auto mode out
 *   dialogs       a request_user_dialog the program sends a host that names its kind in initialize
 *                 (supportedDialogKinds): auto_mode_server_fallback, when auto mode runs on the program's built-in
 *                 classifier and asks whether to go on (Continue) or end the turn (Stop), and refusal_fallback_prompt,
 *                 when safeguards flagged a message and the session paused (Session paused). It is answered with
 *                 { behavior: 'completed', result } or { behavior: 'cancelled' }. An MCP server's request for input
 *                 (the program's elicitation request) is put to the user the same way, as the engine's own kind
 *                 mcp_form, and answered with { action, content }.
 *   held messages what Claude Code's panel says and asks of a message from another session the program holds for the
 *                 user's review: the confirmations of its "always deliver" answers, and the words of their results
 *
 * Each dialog's call starts the conversation's program when it does not run, as Claude Code's panel starts it to fill a
 * dialog; it resolves to null with `error` when the program cannot start.
 *
 * The Sandbox and Skills dialogs are changed as the panel changes them: not over the control channel but by two of the
 * program's subcommands, which read one edit as JSON from their input and write it to the local settings of the
 * conversation's folder (.claude/settings.local.json):
 *
 *   claude [--setting-sources=<sources>] edit-sandbox-settings --json   { mode } | { allowUnsandboxedCommands } |
 *                                                                        { excludeCommand }, `sources` the dialog's
 *   claude edit-skill-overrides --json                                  { name, state, handles }
 *
 * The program that runs reads its settings files again by itself, so the dialog is read again (READ_TRIES times, every
 * READ_EVERY_MS) until it shows the change; when it does not, the answer is marked pending, with the panel's words.
 */
const childProcess = require('child_process');
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');

const ASK_MS = 30000;
const PLUGIN_MS = 60000;
/* The panel's limits for an edit's subcommand, and how often and how long it reads the dialog again after one. */
const EDIT_MS = 30000;
const EDIT_OUTPUT_MAX = 1024 * 1024;
const READ_TRIES = 14;
const READ_EVERY_MS = 300;
const SANDBOX_MODES = Object.freeze(['auto-allow', 'regular', 'disabled']);
const SKILL_STATES = Object.freeze(['on', 'name-only', 'user-invocable-only', 'off']);
const SOURCES = /^(?:(?:user|project|local)(?:,(?:user|project|local))*)?$/;
/* What the panel says of a skill row that cannot be changed here, by what locks it. */
const SKILL_LOCKS = Object.freeze({ plugin: 'Managed with its plugin', author: "Set in the skill's own file", policy: 'Set by a higher-priority configuration',
  flag: 'Set by a higher-priority configuration', 'reserved-name': "Settings can't store an entry with this name; rename the skill's folder or file to configure it" });
const SANDBOX_LOCKED = 'These settings are set by a higher-priority configuration and cannot be changed here.';
const SANDBOX_NO_LOCAL = "This session doesn't read this folder's settings, so changes here wouldn't apply. You can set them in your own settings (~/.claude/settings.json). If you trust this folder later, start a new session.";
const SANDBOX_DEPENDENCIES = 'The sandbox cannot run until the missing dependencies below are installed.';
/* What the panel says when the dialog read again does not show a change, by what was changed, and when the
   subcommand was stopped before it said whether it saved it. */
const PENDING = Object.freeze({
  value: "Saved, but this session still shows the previous value. A higher-priority setting may be overriding it, or the session hasn't picked the change up yet.",
  state: 'Saved, but this session still shows the previous state. It may not have picked the change up yet; reopen this dialog to check.',
});
const UNCONFIRMED = Object.freeze({ output: "Claude Code's reply was too large to confirm the change", timeout: 'Claude Code took too long to confirm the change',
  unexpected: 'Claude Code stopped unexpectedly before it could confirm the change' });
/* The dialog kinds the engine can put to the user: the program's (request_user_dialog), and mcp_form, the card the
   engine draws for an MCP server's request for input (the program's elicitation request), which is not the program's. */
const DIALOG_KINDS = Object.freeze(['auto_mode_server_fallback', 'refusal_fallback_prompt', 'mcp_form']);
const PROGRAM_DIALOG_KINDS = Object.freeze(['auto_mode_server_fallback', 'refusal_fallback_prompt']);
/* What Claude Code's panel says in the auto_mode_server_fallback card when the program gives no words of its own. */
const FALLBACK_TEXT = 'Auto mode is using Claude Code’s built-in classifier in this session, and those classifier requests are billed. Continue to keep going in auto mode, or Stop to end this turn.';
const NUDGES = Object.freeze(['default', 'plan', 'acceptEdits', 'dontAsk', 'bypassPermissions']);
const text = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : []);

/* get_status's answer as { sections: [{ title, rows: [{ label, value }] }] }. */
function statusOf(r) {
  const sections = (r && Array.isArray(r.sections) ? r.sections : []).filter((s) => s && typeof s === 'object').map((s) => ({
    title: text(s.title),
    rows: (Array.isArray(s.rows) ? s.rows : []).filter((x) => x && typeof x.label === 'string').map((x) => ({ label: x.label, value: text(x.value) })),
  }));
  return { sections };
}

/* mcp_status's servers as [{ name, status, scope, error, tools }]. */
function mcpOf(r) {
  return (r && Array.isArray(r.mcpServers) ? r.mcpServers : []).filter((s) => s && typeof s.name === 'string').map((s) => {
    const out = { name: s.name, status: text(s.status) };
    if (s.scope) out.scope = text(s.scope);
    if (s.error) out.error = text(s.error);
    if (Array.isArray(s.tools)) out.tools = s.tools.length;
    if (s.serverInfo && typeof s.serverInfo === 'object' && s.serverInfo.version) out.version = text(s.serverInfo.version);
    return out;
  });
}

/* The errors get_settings names in the settings files: [{ file, path, message }]. */
function settingsErrorsOf(r) {
  return (r && Array.isArray(r.errors) ? r.errors : []).filter((e) => e && (e.message || e.path)).map((e) => ({ file: text(e.file), path: text(e.path), message: text(e.message) }));
}

/* get_skills_dialog's skills as [{ name, displayName, description, source, tokens, state, lockedBy, advertised, aliases }]. */
function skillsOf(r) {
  return (r && Array.isArray(r.skills) ? r.skills : []).filter((s) => s && typeof s.name === 'string').map((s) => {
    const out = { name: s.name, displayName: text(s.display_name || s.name), description: text(s.description), source: text(s.source),
      tokens: Number(s.tokens) || 0, state: text(s.state || 'on'), advertised: s.advertised !== false };
    if (s.locked_by) out.lockedBy = text(s.locked_by);
    const aliases = strings(s.handles && s.handles.aliases);
    if (aliases.length) out.aliases = aliases;
    return out;
  });
}

/* get_sandbox_dialog's answer, its fields named as the rest of the engine names them. */
function sandboxOf(r) {
  if (!r || typeof r !== 'object') return null;
  const x = r.restrictions && typeof r.restrictions === 'object' ? r.restrictions : {};
  const deps = r.dependencies && typeof r.dependencies === 'object' ? r.dependencies : {};
  return {
    supported: r.supported !== false, enabled: r.enabled === true, enabledInSettings: r.enabled_in_settings === true, mode: text(r.mode),
    locked: r.locked === true, overridesLocked: r.overrides_locked === true, policyOrigins: strings(r.policy_origins),
    autoAllowAvailable: r.auto_allow_available === true, noSandboxAllowed: r.no_sandbox_allowed === true, unsandboxedFallback: r.unsandboxed_fallback === true,
    excludedCommands: strings(r.excluded_commands),
    dependencies: { errors: strings(deps.errors), warnings: strings(deps.warnings) },
    restrictions: {
      denyRead: strings(x.fs_deny_read), allowRead: strings(x.fs_allow_read), allowWrite: strings(x.fs_allow_write), denyWrite: strings(x.fs_deny_write),
      allowedDomains: strings(x.network_allowed_domains), deniedDomains: strings(x.network_denied_domains), networkManaged: x.network_managed === true,
      unixSockets: strings(x.unix_sockets), allowAllUnixSockets: x.allow_all_unix_sockets === true,
    },
  };
}

/*
 * The Sandbox dialog as a page draws it: sandboxOf(), with what else the panel reads from get_sandbox_dialog's answer
 * to say what may be changed: `settingSources` (the settings files the session reads), `unsupportedReason`,
 * `unavailableReason`, the restrictions' patterns and Unix sockets that have no effect on this platform
 * (ignoredGlobPatterns, ignoredUnixSockets), and `edits` (sandboxEditsOf).
 */
function sandboxDialogOf(r) {
  const out = sandboxOf(r);
  if (!out) return null;
  const x = r.restrictions && typeof r.restrictions === 'object' ? r.restrictions : {};
  out.restrictions.ignoredGlobPatterns = strings(x.ignored_glob_patterns);
  out.restrictions.ignoredUnixSockets = strings(x.ignored_unix_sockets);
  if (typeof r.setting_sources === 'string') out.settingSources = r.setting_sources;
  if (r.unsupported_reason) out.unsupportedReason = text(r.unsupported_reason);
  if (r.unavailable_reason) out.unavailableReason = text(r.unavailable_reason);
  out.edits = sandboxEditsOf(r);
  return out;
}

/* Whether the program reads no local settings in this session, where the edits are written. */
const noLocal = (r) => typeof r.setting_sources === 'string' && !r.setting_sources.split(',').includes('local');
/* Why the sandbox is not supported here, in the panel's words. */
function unsupportedWords(r) {
  if (r.unsupported_reason === 'wsl1') return 'Sandboxing needs WSL2; it is not available on WSL1.';
  if (r.unsupported_reason === 'excluded_platform') return "Sandboxing is turned off for this platform by your organization's settings.";
  return 'Sandboxing is not available on this platform.';
}

/*
 * What the panel lets the user change in the Sandbox dialog `r` (get_sandbox_dialog's answer):
 *   modes      [{ value, label, description }], the Mode buttons in the panel's order: auto-allow only when the program
 *              offers it, disabled ("No sandbox") only when it allows it
 *   current    the Mode button shown as chosen: regular for a sandbox that is off where "No sandbox" is not offered
 *   reason     the line the panel shows at the top of the dialog when it cannot be changed, '' otherwise
 *   notice     the line it shows when the sandbox is on in the settings but did not start, '' otherwise
 *   locked     { mode, allowUnsandboxedCommands, excludeCommand }: why each edit is not offered, '' when it is
 */
function sandboxEditsOf(r) {
  const deps = r.dependencies && typeof r.dependencies === 'object' ? strings(r.dependencies.errors) : [];
  const supported = r.supported !== false;
  const local = noLocal(r);
  const reason = !supported ? unsupportedWords(r) : r.locked === true ? SANDBOX_LOCKED : deps.length ? SANDBOX_DEPENDENCIES : local ? SANDBOX_NO_LOCAL : '';
  const auto = r.auto_allow_available === true;
  const modes = [
    ...(auto ? [{ value: 'auto-allow', label: 'Sandbox commands, with auto-allow', description: 'Sandboxed commands run without a permission prompt; your ask and deny rules still apply' }] : []),
    { value: 'regular', label: auto ? 'Sandbox commands, with regular permissions' : 'Sandbox commands', description: 'Commands run inside the sandbox; the usual permission prompts apply' },
    ...(r.no_sandbox_allowed === true ? [{ value: 'disabled', label: 'No sandbox', description: 'Commands run outside the sandbox' }] : []),
  ];
  const fallback = !supported ? reason : local ? SANDBOX_NO_LOCAL : r.overrides_locked === true ? 'Set by a higher-priority configuration.'
    : r.enabled_in_settings !== true ? 'Turn the sandbox on to change this.' : '';
  const exclude = !supported ? reason : r.locked === true ? SANDBOX_LOCKED : local ? SANDBOX_NO_LOCAL : '';
  const notice = !supported || r.enabled_in_settings !== true || r.enabled === true || deps.length ? ''
    : r.unavailable_reason ? `The sandbox is on in the settings but cannot run: ${text(r.unavailable_reason)}` : 'The sandbox is on in the settings but did not start in this session; start a new session to try again.';
  return { modes, current: r.no_sandbox_allowed !== true && r.mode === 'disabled' ? 'regular' : text(r.mode), reason, notice, locked: { mode: reason, allowUnsandboxedCommands: fallback, excludeCommand: exclude } };
}

/* A Sandbox dialog edit as the panel takes one: exactly one or more of mode, allowUnsandboxedCommands, excludeCommand. */
function sandboxEditOf(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const out = {};
  for (const [k, v] of Object.entries(e)) {
    if (k === 'mode' && SANDBOX_MODES.includes(v)) out.mode = v;
    else if (k === 'allowUnsandboxedCommands' && typeof v === 'boolean') out.allowUnsandboxedCommands = v;
    else if (k === 'excludeCommand' && typeof v === 'string' && v.trim() && v.length <= 1000) out.excludeCommand = v.trim();
    else return null;
  }
  return Object.keys(out).length ? out : null;
}

/* Why the panel would not offer edit `e` of dialog `r`, in its words; '' when it would. */
function sandboxRefusal(r, e) {
  const ed = sandboxEditsOf(r);
  if (e.mode !== undefined && ed.locked.mode) return ed.locked.mode;
  if (e.mode !== undefined && !ed.modes.some((m) => m.value === e.mode)) return 'This mode is not offered in this session.';
  if (e.allowUnsandboxedCommands !== undefined && ed.locked.allowUnsandboxedCommands) return ed.locked.allowUnsandboxedCommands;
  if (e.excludeCommand !== undefined && ed.locked.excludeCommand) return ed.locked.excludeCommand;
  return '';
}

/* Whether dialog `r` shows edit `e`. */
function sandboxShows(r, e) {
  if (!r || typeof r !== 'object') return false;
  return (e.mode === undefined || r.mode === e.mode)
    && (e.allowUnsandboxedCommands === undefined || r.unsandboxed_fallback === e.allowUnsandboxedCommands)
    && (e.excludeCommand === undefined || strings(r.excluded_commands).includes(e.excludeCommand.replace(/^["']|["']$/g, '').trim()));
}

/* A skill's handles as the program gave them and its subcommand takes them back; undefined for none, null for a shape it does not take. */
function skillHandlesOf(h) {
  if (h === undefined) return undefined;
  if (!h || typeof h !== 'object' || Array.isArray(h)) return null;
  const out = {};
  for (const [k, v] of Object.entries(h)) {
    if (k === 'unqualified_name' && typeof v === 'string' && v.length <= 500) out.unqualified_name = v;
    else if (k === 'aliases' && Array.isArray(v) && v.length <= 20 && v.every((x) => typeof x === 'string' && x.length <= 500)) out.aliases = v.slice();
    else if (k === 'bare_name_reserved' && typeof v === 'boolean') out.bare_name_reserved = v;
    else return null;
  }
  return out;
}

/*
 * Runs one of the program's edit subcommands, `claude <rootArgs> <subcommand> --json` with `input` as JSON on its input,
 * through `launch(args)` and `run` (plugin-ops.js runCommand's shape). Resolves to {} when it saved the edit, or to
 * { unconfirmed } when it was stopped before it said ('timeout', 'output', 'unexpected'), as the panel goes on to read
 * the dialog then; rejects with what the program said, or the panel's words for `what` when it said nothing.
 */
async function runEdit({ launch, run, cwd, rootArgs = [], subcommand, input, what }) {
  const l = launch([...rootArgs, subcommand, '--json']);
  if (!l) throw new Error('No Claude Code program was found.');
  const env = { ...l.env };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION', 'TRACEPARENT', 'TRACESTATE']) delete env[k];
  const r = await run(l.command, l.args, { cwd, env, timeout: EDIT_MS, stdin: JSON.stringify(input), maxBuffer: EDIT_OUTPUT_MAX });
  if (r.tooLarge) return { unconfirmed: 'output' };
  if (r.timedOut) return { unconfirmed: 'timeout' };
  if (typeof r.code !== 'number') return { unconfirmed: 'unexpected' };
  if (r.code !== 0) {
    const said = text(r.stderr).replace(/\u001B\[[0-9;]*m/g, '').trim().replace(/^Error:\s*/, '');
    throw Object.assign(new Error(said || `Claude Code could not save ${what} (exit code ${r.code}).`), { code: 'failed' });
  }
  return {};
}

/* Reads `read()` until `shows` accepts it, READ_TRIES times at most; resolves to { value, shown }. */
async function readUntil(read, shows, { tries = READ_TRIES, every = READ_EVERY_MS } = {}) {
  let value = await read();
  for (let i = 0; i < tries && !shows(value); i++) {
    await new Promise((resolve) => setTimeout(resolve, every));
    value = await read();
  }
  return { value, shown: shows(value) };
}

/* `state` after an edit: as it is when the dialog shows the edit, else marked pending with the panel's words for `what`
   ('value' or 'state'), and with `unconfirmed` when the subcommand was stopped. */
function settled(state, { shown, unconfirmed }, what) {
  if (shown) return state;
  return { ...state, pending: true, ...(unconfirmed ? { unconfirmed } : {}),
    notice: unconfirmed ? `${UNCONFIRMED[unconfirmed]}, and this session still shows the previous ${what}. Try again, or reopen this dialog to check.` : PENDING[what] };
}

/* Why the skill row `row` (get_skills_dialog's) cannot be changed, in the panel's words; '' when it can. */
const skillLockOf = (row) => (row && row.locked_by ? SKILL_LOCKS[row.locked_by] || 'Set by a higher-priority configuration' : '');

/*
 * The row of the program's model list `models` that Claude Code's panel uses for `model`: Default's for '' or
 * 'default', else the row whose value is `model` or `model` without its 1M context mark, else the row that resolves to
 * either; undefined when none does.
 */
function modelRowOf(models, model) {
  const list = Array.isArray(models) ? models.filter((x) => x && typeof x === 'object') : [];
  const named = !model || model === 'default' ? 'default' : String(model);
  const bare = named.replace(/\[1m\]$/i, '');
  return list.find((x) => x.value === named) || list.find((x) => x.value === bare) || list.find((x) => x.resolvedModel === named || x.resolvedModel === bare);
}

/* Whether model row `row` runs auto mode; Claude Code's panel counts a row that leaves supportsAutoMode out as one that
   does not. */
const runsAuto = (row) => (row.supportsAutoMode ?? false) !== false;

/*
 * What the answer to initialize `info` says of auto mode for a page's cards, with `effective` the settings get_settings
 * gave, `model` the model in use (modelRowOf()) and `answered` true once the user answered the offer here:
 *   { nudge, noticeSeen, fromDefaultFallback, bypassOffer, available }
 * `nudge` is the mode the user is in when the program offers to make auto mode the default ('' when it does not, and
 * 'bypassLaunch' for its offer to use auto mode instead of bypassing permissions); `available` is 'available',
 * 'settings' (the settings turn auto mode off), 'model' (the model's row does not run it, runsAuto()) or 'unknown' (no
 * answer to initialize yet, or no row for the model). `unavailable` holds the words Claude Code's mode menu shows for
 * auto mode for a 'settings' or 'model' result. It is '' while auto mode is available or unknown, where no model's row
 * says it runs auto mode, and while the model is `provisional` (the one the settings name, before the program has said
 * which it runs), as Claude Code's panel holds auto mode unknown until then.
 *
 * `bypassSwitch`, while the settings ask to start in Bypass permissions and the program started in another mode in its
 * place (bypass_auto_switch, switchedOf()), is what Claude Code's panel asks when Bypass permissions is chosen then
 * ("Switch to bypass permissions?"), until it is answered (`switchAnswered`): { pauseDays, hasSwitched, asksReason,
 * introducesSetup, choices }, `choices` the answers in the panel's order, each { id, label, mode? }: the mode to switch to
 * (stay keeps the mode); bypass_now and bypass_always switch back to Bypass permissions through
 * answerBypassSwitch() (conversation.js), for `pauseDays` days or for as long as the settings ask for it. The panel's
 * offer to set auto mode up is not among them: it runs in a terminal.
 */
function autoModeOf(info, { effective = null, model = '', provisional = false, answered = false, switchAnswered = false, mode = '' } = {}) {
  const i = info && typeof info === 'object' ? info : {};
  const offer = i.bypass_auto_offer && typeof i.bypass_auto_offer === 'object' ? { isFree: i.bypass_auto_offer.is_free === true, asksReason: i.bypass_auto_offer.asks_reason === true } : null;
  const nudge = answered ? '' : offer ? 'bypassLaunch' : NUDGES.includes(i.auto_default_nudge) ? i.auto_default_nudge : '';
  const e = effective && typeof effective === 'object' ? effective : null;
  const off = e && ((e.permissions && e.permissions.disableAutoMode === 'disable') || e.disableAutoMode === 'disable');
  const models = Array.isArray(i.models) ? i.models : [];
  const m = modelRowOf(models, model);
  const available = !info ? 'unknown' : off ? 'settings' : m && !runsAuto(m) ? 'model' : m ? 'available' : 'unknown';
  /* As Claude Code's mode menu says it, and only where some model can run auto mode. */
  const anyAuto = models.some((x) => x && x.supportsAutoMode === true);
  const unavailable = !anyAuto ? '' : available === 'settings' ? 'Turned off in Claude Code settings' : available === 'model' && !provisional ? 'Not available for the selected model' : '';
  const sw = switchAnswered ? null : switchedOf(i.bypass_auto_switch);
  const now = mode || (typeof i.current_permission_mode === 'string' ? i.current_permission_mode : '') || 'default';
  return {
    nudge, noticeSeen: i.auto_default_notice_seen === true, fromDefaultFallback: i.permission_mode_from_default_fallback === true && i.current_permission_mode === 'auto',
    ...(offer && !answered ? { bypassOffer: offer } : {}), available, ...(unavailable ? { unavailable } : {}),
    ...(sw && now !== 'bypassPermissions' ? { bypassSwitch: { ...sw, choices: switchChoices(now, sw.pauseDays, available === 'available' || now === 'auto') } } : {}),
  };
}

/* What Claude Code's panel calls a permission mode in a sentence. */
const MODE_WORDS = Object.freeze({ default: 'manual mode', acceptEdits: 'accept edits mode', plan: 'plan mode', auto: 'auto mode', dontAsk: "don't ask mode", bypassPermissions: 'bypass permissions' });
const modeWords = (m) => MODE_WORDS[m] || m;
/* "for this session" or "for N days", as the panel says how long switching back lasts. */
const forDays = (n) => (n === 0 ? 'for this session' : `for ${n} ${n === 1 ? 'day' : 'days'}`);
/* What Claude Code's panel says once the program started in auto mode where the settings ask for Bypass permissions. */
const SWITCHED_LINE = 'Started in auto mode instead of bypass permissions · choose Bypass permissions in the mode menu to switch back';

/* The program's bypass_auto_switch as Claude Code's panel takes it, or null when it is not one: a number of days of
   zero or more, and the four flags. */
function switchedOf(v) {
  if (!v || typeof v !== 'object' || !Number.isInteger(v.pause_days) || v.pause_days < 0) return null;
  if (!['offers_setup', 'introduces_setup', 'has_switched', 'asks_reason'].every((k) => typeof v[k] === 'boolean')) return null;
  return { pauseDays: v.pause_days, hasSwitched: v.has_switched, asksReason: v.asks_reason, introducesSetup: false };
}

/* The answers of "Switch to bypass permissions?" for a conversation in mode `from`, as Claude Code's panel lists them,
   without its auto mode setup; `auto` says whether auto mode is offered. Those marked `cycledOnly` the panel lists only
   when Bypass permissions was reached with Shift+Tab. */
function switchChoices(from, pauseDays, auto) {
  const out = [];
  if (auto && from !== 'auto') out.push({ id: 'auto', label: 'Switch to auto mode', mode: 'auto' });
  if (from !== 'plan') out.push({ id: 'plan', label: 'Switch to plan mode', mode: 'plan', cycledOnly: true });
  if (from !== 'default') out.push({ id: 'manual', label: 'Switch to manual mode', mode: 'default', cycledOnly: true });
  out.push({ id: 'stay', label: `Stay in ${modeWords(from)}` });
  out.push({ id: 'bypass_now', label: `Use bypass permissions ${forDays(pauseDays)}`, mode: 'bypassPermissions' });
  out.push({ id: 'bypass_always', label: 'Always start in bypass permissions when your settings ask for it', mode: 'bypassPermissions' });
  return out;
}

/* What Claude Code's panel says once "Switch to bypass permissions?" was answered with `id`, from mode `from` to mode
   `to`: 'applied', 'unchanged' or 'refused' (`outcome`). */
function switchedWords(id, { pauseDays = 0, from = 'default', to = from, outcome = 'unchanged' } = {}) {
  if (outcome !== 'applied') return `Stayed in ${modeWords(from)}${outcome === 'refused' ? ` · couldn't switch to ${modeWords(to)}` : ''}`;
  const head = `Switched to ${modeWords(to)}`;
  return id === 'bypass_always' ? `${head}, now and whenever your settings ask for it` : id === 'bypass_now' ? `${head} ${forDays(pauseDays)}` : head;
}

/*
 * Messages from other sessions the program holds for the user's review (peer_message_hold, mapper.js heldMessageOf()),
 * as Claude Code's panel answers them. An answer is one of deliver, drop, always-in-session (deliver it and later ones
 * from such senders in this session) and always-on-computer (deliver it and set crossSessionInbound to accept in the
 * user settings). The two "always" answers are confirmed first, with the words heldConfirmations() gives.
 */
const HELD_CHOICES = Object.freeze(['deliver', 'drop', 'always-in-session', 'always-on-computer']);
/* What Claude Code's panel says after an answer, by its result; none for answered and went-back. */
const HELD_RESULTS = Object.freeze({
  'more-held': 'Always deliver was not turned on, because another message was held while you were choosing. Choose it again to see how many messages it delivers.',
  'already-decided': 'Your answer did not apply: that message was already delivered or dropped, a setting now holds or refuses it, or answering here was turned off. If you chose Always deliver, it was not turned on.',
  'setting-saved': 'Always deliver is on for every session on this computer, unless a project or your organization holds messages. To turn it off, remove "crossSessionInbound" from your user settings file.',
  'setting-not-saved': 'Couldn\'t save "Always deliver in every session", so later messages may still be held. To turn it on, set "crossSessionInbound" to "accept" in your user settings file.',
});

/* The holds `held` (hold id -> { cause, always_scope, session_class }) an "always" answer `r` ({ choice, scope }) would
   deliver as well. */
function alwaysTargets(held, r) {
  return [...(held || new Map())].filter(([, { cause, always_scope: scope }]) => (r.choice === 'always-in-session'
    ? scope === 'mine' || scope === r.scope : cause !== undefined && cause !== 'repo-setting' && cause !== 'managed-setting')).map(([id]) => id);
}

/* The confirmations of "always" answer `r` that would deliver `count` held messages, in order: [{ title, detail,
   decline, accept }]. */
function heldConfirmations(r, count) {
  const now = `Turning this on delivers ${count} held messages`;
  const risk = ' A session that has read something malicious could pass instructions on.';
  if (r.choice === 'always-in-session') {
    const from = r.scope === 'mine' ? 'any program running as you on this computer' : 'any sender';
    const then = r.sessionClass === 'bypass' ? 'reach Claude without your review, and this session runs commands without asking.'
      : 'reach Claude without your review, and some modes edit files or run commands without asking.';
    return [{ title: 'Always deliver in this session?', detail: [count > 1 ? `${now} now.` : '', `Messages from ${from} will ${then}${risk}`, 'To turn this off, choose Turn off above the message box.'].filter(Boolean).join('\n\n'),
      decline: 'Go back', accept: 'Turn on and deliver' }];
  }
  return [
    { title: 'Always deliver in every session on this computer?', detail: [count > 1 ? `${now} now. It also delivers messages held in your other open sessions.` : 'Turning this on also delivers messages held in your other open sessions.',
      `Messages from any sender, on any computer or in the cloud, will reach Claude without your review, now and in new sessions. That includes sessions that run commands without asking.${risk}`,
      'To turn this off, remove "crossSessionInbound" from your user settings file.'].join('\n\n'), decline: 'Go back', accept: 'Turn on and deliver' },
    { title: 'Save this choice for every session?', detail: 'Messages from any sender will reach Claude without your review until you remove "crossSessionInbound" from your user settings file.',
      decline: 'Go back', accept: 'Save and deliver' },
  ];
}

/* Sets crossSessionInbound to accept in the user settings of Claude Code folder `config`, as Claude Code's panel saves
   "Always deliver in every session"; throws when the file sets another value or cannot be read. */
function writeInboundAccept(config) {
  const file = path.join(config, 'settings.json');
  let d = {};
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (!e || e.code !== 'ENOENT') throw new Error('The user settings file could not be read.'); d = {}; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('The user settings file is not an object.');
  if ((d.crossSessionInbound === undefined ? 'accept' : d.crossSessionInbound) !== 'accept') throw new Error('crossSessionInbound is already set');
  if (d.crossSessionInbound === 'accept') return;
  fs.mkdirSync(config, { recursive: true });
  writeAtomic(file, JSON.stringify({ ...d, crossSessionInbound: 'accept' }, null, 2) + '\n');
}

/* Writes permissions.defaultMode of the user settings in Claude Code folder `config`; true when the file changed. */
function writeDefaultMode(config, mode) {
  const file = path.join(config, 'settings.json');
  let d = {};
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (!e || e.code !== 'ENOENT') return false; d = {}; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  const p = d.permissions && typeof d.permissions === 'object' && !Array.isArray(d.permissions) ? d.permissions : {};
  if (p.defaultMode === mode) return false;
  d.permissions = { ...p, defaultMode: mode };
  fs.mkdirSync(config, { recursive: true });
  writeAtomic(file, JSON.stringify(d, null, 2) + '\n');
  return true;
}

/*
 * The card of a request_user_dialog, as a `dialog` event: { requestId, kind, title, paragraphs, helpUrl, choices },
 * `choices` [{ id, label, declines }] in the order Claude Code's panel puts them; null for a kind the engine cannot put.
 * Kinds:
 *   autoModeFallback   auto_mode_server_fallback: auto mode runs on the program's built-in classifier; Continue or Stop
 *   sessionPaused      refusal_fallback_prompt (pausedOf()): safeguards flagged a message and the program, told not to
 *                      switch models then, paused the session; switch to the fallback model, or edit the message and
 *                      retry, the card `closable` besides (respondDialog() with no choice)
 * `models` are the models of the program's answer to initialize, whose names the card says.
 */
function dialogOf(req, requestId, { models = [] } = {}) {
  if (req && req.dialog_kind === 'refusal_fallback_prompt') return pausedOf(req, requestId, models);
  if (!req || req.dialog_kind !== 'auto_mode_server_fallback') return null;
  const p = req.payload && typeof req.payload === 'object' ? req.payload : {};
  const helpUrl = typeof p.helpUrl === 'string' && /^https:\/\/([a-z0-9-]+\.)*(claude\.com|anthropic\.com)(\/|$)/i.test(p.helpUrl) ? p.helpUrl : '';
  const paragraphs = strings(p.paragraphs);
  const ev = { type: 'dialog', requestId, kind: 'autoModeFallback', title: text(p.title).trim(), paragraphs: paragraphs.length || text(p.title).trim() ? paragraphs : [FALLBACK_TEXT],
    choices: [{ id: 'continue', label: 'Continue' }, { id: 'interrupt', label: 'Stop', declines: true }] };
  if (helpUrl) ev.helpUrl = helpUrl;
  if (typeof p.gatewayHost === 'string' && p.gatewayHost.trim()) ev.gatewayHost = p.gatewayHost.trim();
  if (typeof req.tool_use_id === 'string' && req.tool_use_id) ev.toolId = req.tool_use_id;
  return ev;
}

/* What Claude Code's panel says of a message its safeguards flagged in a category it names, and the pages it links to. */
const FLAGGED_WORDS = Object.freeze({
  bio: 'Our intentionally broad safeguards allow us to deliver more capabilities faster, but can sometimes flag legitimate biology tasks.',
  cyber: 'Our intentionally broad safeguards allow us to deliver more capabilities faster, but can sometimes flag legitimate coding and cybersecurity tasks.',
});
const FLAGGED_HELP = Object.freeze({ opus5: 'https://support.claude.com/en/articles/16049681', fable: 'https://support.claude.com/en/articles/15363606', other: 'https://support.claude.com/en/articles/8106465' });
const MODEL_FAMILIES = Object.freeze(['opus', 'sonnet', 'haiku', 'fable']);

/* A model as Claude Code's panel names it: its display name in `models`, else its family and version (Opus 4.7),
   else its id. */
function modelWords(id, models) {
  const m = String(id || '');
  const listed = (Array.isArray(models) ? models : []).find((x) => x && x.value === m && typeof x.displayName === 'string' && x.displayName.trim());
  if (listed) return listed.displayName.trim();
  const v = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?![\d])/.exec(m.toLowerCase());
  if (v && MODEL_FAMILIES.includes(v[1])) return `${v[1][0].toUpperCase()}${v[1].slice(1)} ${v[2]}${v[3] ? `.${v[3]}` : ''}${/\[1m\]$/i.test(m) ? ' 1M' : ''}`;
  return m;
}

/* The program's own words for a flagged message (servedNotice), with {model} the model's name, when they are short plain
   words; '' otherwise. */
function servedWords(notice, model) {
  const t = notice && typeof notice === 'object' && typeof notice.text === 'string' ? notice.text.replace(/\s+/g, ' ').trim() : '';
  if (!t || t.length > 400 || /[{}]/.test(t.replaceAll('{model}', '')) || /[<>\u0000-\u001f]/.test(t)) return '';
  return t.replaceAll('{model}', model);
}

/*
 * The Session paused card of a refusal_fallback_prompt request: the words Claude Code's panel shows when the model's
 * safeguards flagged a message and the session paused, its Learn more link, and its two answers, retry_fallback (Switch
 * to the fallback model) and edit_prompt (Edit prompt and retry with the model, which puts the flagged message back in
 * the message box: `retractedMessageIds` are the messages the program took back). null without the two models.
 */
function pausedOf(req, requestId, models) {
  const p = req.payload && typeof req.payload === 'object' ? req.payload : {};
  if (typeof p.originalModel !== 'string' || typeof p.fallbackModel !== 'string' || !p.originalModel || !p.fallbackModel) return null;
  const name = modelWords(p.originalModel, models), fallback = modelWords(p.fallbackModel, models);
  const category = typeof p.apiRefusalCategory === 'string' ? p.apiRefusalCategory : '';
  const served = servedWords(p.servedNotice, name);
  const words = served || `${name}'s safeguards flagged this message. ${FLAGGED_WORDS[category] || 'This sometimes happens with safe, normal conversations.'}`;
  const own = served && p.servedNotice && typeof p.servedNotice.learnMoreUrl === 'string' && /^https:\/\//.test(p.servedNotice.learnMoreUrl) ? p.servedNotice.learnMoreUrl : '';
  const id = p.originalModel.toLowerCase().replace(/\[1m\]$/, '');
  const helpUrl = own || (id.includes('claude-opus-5') && !id.includes('claude-opus-5-5') ? FLAGGED_HELP.opus5 : id === 'fable' || id.includes('claude-fable-') ? FLAGGED_HELP.fable : FLAGGED_HELP.other);
  const ev = { type: 'dialog', requestId, kind: 'sessionPaused', title: 'Session paused', paragraphs: [words], helpUrl, closable: true,
    originalModel: p.originalModel, fallbackModel: p.fallbackModel, retractedMessageIds: [...new Set(strings(p.retractedMessageUuids))],
    choices: [{ id: 'retry_fallback', label: `Switch to ${fallback}` }, { id: 'edit_prompt', label: `Edit prompt and retry with ${name}`, declines: true }] };
  if (category) ev.category = category;
  return ev;
}

/* Hosts of Claude's own sign-in and account pages, which an MCP server's link is not let open. */
const CLAUDE_HOSTS = /(^|\.)(claude\.ai|claude\.com|claude\.app|anthropic\.com|claude\.new|claude\.design)$/i;
/* A link an MCP server asks the user to open, as Claude Code's panel takes one: an http or https page that is not one of
   Claude's own; '' otherwise. */
function linkOf(url) {
  let u;
  try { u = new URL(String(url || '')); } catch (_) { return ''; }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !u.href.startsWith(`${u.origin}/`) || CLAUDE_HOSTS.test(u.hostname)) return '';
  return u.href;
}

/* An MCP server's name as Claude Code's panel shows it: letters, digits and . _ : @ - and spaces, at most 64. */
const serverWords = (n) => String(n || '').replace(/[^\p{L}\p{M}\p{N} ._:@-]|[\u02B0-\u02FF\p{DI}]/gu, '_').slice(0, 64);

/*
 * The card of an MCP server's request for input (the program's elicitation request, mcp_form), as a `dialog` event of
 * kind 'mcpForm': { requestId, kind, title, serverName, message, link | schema, choices }. A request to open a page has
 * `link` (linkOf()) and the answers open (the page opens `link`, then answers accept), accept (I'm done, continue) and
 * decline; a form has `schema` { properties, required }, the server's JSON Schema of its fields, and the answers accept
 * (with the form's content, respondDialog()'s third argument) and decline. { unsafe: true } for a link that is not let
 * open, which is not put to the user; null for a request that is neither.
 */
function mcpFormOf(req, requestId) {
  if (!req || typeof req !== 'object') return null;
  const serverName = serverWords(req.mcp_server_name);
  const message = text(req.message);
  if (req.mode === 'url') {
    const link = linkOf(req.url);
    if (!link) return { unsafe: true, serverName };
    return { type: 'dialog', requestId, kind: 'mcpForm', title: `MCP server “${serverName}” asks you to open a link`, serverName, message, link, paragraphs: [message],
      choices: [{ id: 'open', label: 'Open in browser' }, { id: 'accept', label: 'I’m done, continue' }, { id: 'decline', label: 'Decline', declines: true }] };
  }
  const s = req.requested_schema && typeof req.requested_schema === 'object' ? req.requested_schema : {};
  const properties = s.properties && typeof s.properties === 'object' && !Array.isArray(s.properties) ? s.properties : {};
  return { type: 'dialog', requestId, kind: 'mcpForm', title: `MCP server “${serverName}” asks for your input`, serverName, message, paragraphs: [message],
    schema: { properties, required: strings(s.required) },
    choices: [{ id: 'accept', label: 'Submit' }, { id: 'decline', label: 'Decline', declines: true }] };
}

/* An MCP form's content as the program takes it back: each field a string, a number, a boolean or a list of strings;
   null for anything else. */
function formContentOf(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    if (typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x))) out[k] = x;
    else if (Array.isArray(x) && x.every((y) => typeof y === 'string')) out[k] = x.slice();
    else return null;
  }
  return out;
}

/* The fields of a load error's or a note's details that Claude Code's panel reads, and the values it knows for
   registrationHidden (the reason a marketplace that is added cannot be used). */
const DETAIL_FIELDS = Object.freeze(['plugin', 'marketplace', 'dependency', 'serverName', 'component', 'path', 'url', 'related']);
const HIDDEN_REGISTRATIONS = Object.freeze(['network-location', 'source', 'declaration']);
const REDACTED_URL = '[redacted URL]';

/*
 * errorDetails or noteDetails as the panel takes them: one entry for each line of `lines`, or none at all when the
 * counts differ; each entry { type, ...the string fields of DETAIL_FIELDS }, or null when it has no type.
 */
function detailsOf(details, lines) {
  if (!Array.isArray(details) || !Array.isArray(lines) || details.length !== lines.length) return undefined;
  return details.map((d) => {
    if (!d || typeof d !== 'object' || Array.isArray(d) || typeof d.type !== 'string') return null;
    const out = { type: d.type };
    for (const k of DETAIL_FIELDS) if (typeof d[k] === 'string') out[k] = d[k];
    if (d.type === 'marketplace-not-found' && typeof d.registrationHidden === 'string' && d.registrationHidden) {
      out.registrationHidden = HIDDEN_REGISTRATIONS.includes(d.registrationHidden) ? d.registrationHidden : 'unrecognized';
    }
    if (d.type === 'dependency-unsatisfied' && d.needsOtherClaudeCodeVersion === true) out.needsOtherClaudeCodeVersion = true;
    return out;
  });
}

/*
 * A string of a plugin's source without what can carry a credential: a URL loses its query, its fragment and, unless it
 * is an ssh or git URL with a user name alone, its user name and password; an address of the form
 * user:secret@host:path, or one that names a scheme but does not parse and has an @ in it, becomes REDACTED_URL.
 * { value, cut }, `cut` when something was taken out.
 */
function cutOf(v) {
  if (typeof v !== 'string' || !v) return { value: v, cut: false };
  const s = v.trim();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
    const at = s.indexOf('@');
    const slash = s.indexOf('/');
    return at > 0 && (slash === -1 || at < slash) && s.slice(0, at).includes(':') ? { value: REDACTED_URL, cut: true } : { value: v, cut: false };
  }
  let u;
  try { u = new URL(s); } catch (_) { return s.includes('@') ? { value: REDACTED_URL, cut: true } : { value: v, cut: false }; }
  const user = u.password !== '' || (u.username !== '' && !/^(?:ssh|git\+ssh|ssh\+git|git):$/i.test(u.protocol));
  if (!user && !u.search && !u.hash) return { value: v, cut: false };
  if (user) { u.username = ''; u.password = ''; }
  u.search = '';
  u.hash = '';
  return { value: u.toString().replace(/\/$/, ''), cut: true };
}

/* An available plugin's source as the program gives it (a path in its marketplace, or { source, repo | url | package,
   path, ref, sha, ... }), every string cut by cutOf(); { source, cut }. */
function sourceOf(src) {
  if (typeof src === 'string') return { source: src, cut: false };
  if (!src || typeof src !== 'object' || Array.isArray(src)) return { source: undefined, cut: false };
  let cut = false;
  const source = Object.fromEntries(Object.entries(src).map(([k, v]) => {
    if (typeof v !== 'string') return [k, v];
    const c = cutOf(v);
    cut = cut || c.cut;
    return [k, c.value];
  }));
  return { source, cut };
}

/* The servers of mcp_status's answer (the answer, its list, or a list as mcpOf() gives it) by name. */
function statusesOf(r) {
  const list = Array.isArray(r) ? r : r && Array.isArray(r.mcpServers) ? r.mcpServers : [];
  return new Map(list.filter((s) => s && typeof s.name === 'string').map((s) => [s.name, s]));
}

/*
 * A plugin's MCP servers: { <name>: { url, status, error } }. `url` is the one the plugin gives a server that has one,
 * cut by cutOf(); `status` and `error` are what the program says of plugin:<namespace>:<name> in `statuses`.
 */
function pluginServersOf(servers, namespace, statuses) {
  return Object.fromEntries(Object.entries(servers).map(([name, cfg]) => {
    const s = {};
    if (cfg && typeof cfg === 'object' && typeof cfg.url === 'string') s.url = cutOf(cfg.url).value;
    const st = statuses && statuses.get(`plugin:${namespace}:${name}`);
    if (st) {
      s.status = text(st.status);
      if (st.error) s.error = text(st.error);
    }
    return [name, s];
  }));
}

/*
 * The plugins of a channel's program, by its command line: { installed, available, marketplaces, error }.
 *   installed     [{ id, name, marketplace, version, scope, enabled, displayName, summary, category, builtin, lock,
 *                 projectPath, hasUserConfig, dataSize, errors, errorDetails, notes, noteDetails, mcpServers,
 *                 mcpServerNamespace }],
 *                 `lock` 'on' or 'off' for a plugin the user cannot turn on or off (a built-in one, or one the
 *                 organization manages), `projectPath` the folder a project or local install is for, `hasUserConfig`
 *                 true for a plugin that has options to set (claude plugin configure), left out for a built-in one
 *                 locked off as Claude Code's panel leaves it out, and `dataSize`
 *                 { bytes, human } of the plugin named by `dataSizeOf`, the data an uninstall deletes. `errors` are the
 *                 program's words for why the plugin is not loaded and `notes` for what of it is not running although
 *                 it loads, each with `errorDetails` / `noteDetails` (detailsOf()). `mcpServers` are the servers the
 *                 plugin declares (pluginServersOf()), which the program names plugin:<mcpServerNamespace>:<name>.
 *   available     with `available`: [{ id, name, description, marketplace, version, installCount, source,
 *                 sourceIsCut }], `source` as sourceOf() gives it, `sourceIsCut` when something was taken out of it
 *   marketplaces  [{ name, source, path }]
 * `mcpStatus` is mcp_status's answer of a conversation's program (or its list), or a function that resolves to it;
 * with it the answer has `mcpStatusRead: true`, or `mcpStatusError` when the function failed, and the servers have
 * their status. A field the program does not give is left out.
 * `run(command, args, { cwd, env, timeout })` is a Promise of { stdout } (execFile's by default).
 */
async function listPlugins({ launch, cwd, available = false, marketplaces = true, dataSizeOf = '', mcpStatus, run = execRun }) {
  const out = { installed: [], available: [], marketplaces: [] };
  const statusRead = mcpStatus === undefined || mcpStatus === null ? null
    : Promise.resolve().then(() => (typeof mcpStatus === 'function' ? mcpStatus() : mcpStatus)).then((r) => ({ statuses: statusesOf(r) }), (e) => ({ error: String((e && e.message) || e) }));
  const go = async (args) => {
    const l = launch(args);
    if (!l) throw new Error('No Claude Code program was found.');
    return run(l.command, l.args, { cwd, env: l.env, timeout: PLUGIN_MS });
  };
  const list = ['plugin', 'list', '--json', ...(available ? ['--available'] : []), ...(dataSizeOf ? [`--data-size=${dataSizeOf}`] : [])];
  let raw;
  try { raw = await go([...list, '--locked-off']); } catch (e) {
    if (!/locked-off|unknown option/i.test(String((e && e.message) || ''))) { out.error = String((e && e.message) || e); return out; }
    try { raw = await go(list); } catch (e2) { out.error = String((e2 && e2.message) || e2); return out; }
  }
  let d;
  try { d = JSON.parse(raw.stdout); } catch (_) { out.error = 'Claude Code did not list its plugins as JSON.'; return out; }
  const read = statusRead ? await statusRead : null;
  if (read && read.error !== undefined) out.mcpStatusError = read.error;
  else if (read) out.mcpStatusRead = true;
  const statuses = read && read.statuses;
  const installed = Array.isArray(d) ? d : d && Array.isArray(d.installed) ? d.installed : [];
  out.installed = installed.filter((p) => p && typeof p.id === 'string').map((p) => {
    const at = p.id.lastIndexOf('@');
    const row = { id: p.id, name: at > 0 ? p.id.slice(0, at) : p.id, marketplace: at > 0 ? p.id.slice(at + 1) : '', version: text(p.version), scope: text(p.scope), enabled: p.enabled === true };
    if (p.displayName) row.displayName = text(p.displayName);
    if (p.summary || p.description) row.summary = text(p.summary || p.description);
    if (p.category) row.category = text(p.category);
    if (row.marketplace === 'builtin') row.builtin = true;
    if (p.projectEnabled === true) row.projectEnabled = true;
    if (p.lock === 'on' || p.lock === 'off') row.lock = p.lock;
    else if (p.scope === 'managed') row.lock = 'on';
    if (typeof p.projectPath === 'string' && p.projectPath) row.projectPath = p.projectPath;
    if (p.hasUserConfig === true && !(row.builtin && row.lock === 'off')) row.hasUserConfig = true;
    if (p.dataDirSize && typeof p.dataDirSize === 'object' && Number.isFinite(p.dataDirSize.bytes)) row.dataSize = { bytes: p.dataDirSize.bytes, human: text(p.dataDirSize.human) };
    else if (p.dataDirUnreadable === true) row.dataUnreadable = true;
    for (const [lines, details] of [['errors', 'errorDetails'], ['notes', 'noteDetails']]) {
      if (!Array.isArray(p[lines]) || !p[lines].length) continue;
      row[lines] = p[lines].map(text);
      const ds = detailsOf(p[details], p[lines]);
      if (ds) row[details] = ds;
    }
    if (p.mcpServers && typeof p.mcpServers === 'object' && !Array.isArray(p.mcpServers)) {
      row.mcpServerNamespace = typeof p.mcpServerNamespace === 'string' && p.mcpServerNamespace ? p.mcpServerNamespace : row.name;
      row.mcpServers = pluginServersOf(p.mcpServers, row.mcpServerNamespace, statuses);
    }
    return row;
  });
  if (available && d && Array.isArray(d.available)) {
    out.available = d.available.filter((p) => p && typeof p.pluginId === 'string').map((p) => {
      const row = { id: p.pluginId, name: text(p.name), description: text(p.description), marketplace: text(p.marketplaceName), ...(p.version ? { version: text(p.version) } : {}) };
      if (Number.isFinite(p.installCount)) row.installCount = p.installCount;
      const src = sourceOf(p.source);
      if (src.source !== undefined) row.source = src.source;
      if (src.cut) row.sourceIsCut = true;
      return row;
    });
  }
  if (marketplaces) {
    try {
      const m = JSON.parse((await go(['plugin', 'marketplace', 'list', '--json'])).stdout);
      out.marketplaces = (Array.isArray(m) ? m : []).filter((x) => x && typeof x.name === 'string').map((x) => ({ name: x.name, source: text(x.source), path: text(cutOf(text(x.path || x.url || x.repo)).value) }));
    } catch (e) { out.marketplacesError = String((e && e.message) || e); }
  }
  return out;
}

function execRun(command, args, { cwd, env, timeout }) {
  return new Promise((resolve, reject) => {
    const shell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(command);
    childProcess.execFile(command, args, { cwd, env, timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024, shell }, (err, stdout, stderr) => {
      if (err) { const e = new Error(String(stderr || '').trim() || err.message); e.code = err.code; reject(e); } else resolve({ stdout: String(stdout || '') });
    });
  });
}

module.exports = { statusOf, mcpOf, settingsErrorsOf, skillsOf, sandboxOf, sandboxDialogOf, sandboxEditsOf, sandboxEditOf, sandboxRefusal, sandboxShows, skillHandlesOf, skillLockOf, runEdit, readUntil, settled,
  autoModeOf, modelRowOf, runsAuto, writeDefaultMode, dialogOf, listPlugins, detailsOf, cutOf, sourceOf, pluginServersOf, execRun, DIALOG_KINDS, FALLBACK_TEXT, ASK_MS, SANDBOX_MODES, SKILL_STATES, SOURCES, PENDING,
  UNCONFIRMED, SKILL_LOCKS, REDACTED_URL, PROGRAM_DIALOG_KINDS, SWITCHED_LINE, switchedOf, switchChoices, switchedWords, modeWords, pausedOf, modelWords, mcpFormOf, formContentOf, linkOf,
  HELD_CHOICES, HELD_RESULTS, alwaysTargets, heldConfirmations, writeInboundAccept, servedWords, FLAGGED_WORDS };
