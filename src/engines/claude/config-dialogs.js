// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Claude Code's own panel shows and changes in its Hooks, Permission rules and Memory dialogs, as the program
 * gives it over stream-json and as the program's subcommands write it:
 *
 *   hooks        get_hooks_listing: each hook with its event, matcher, source and what it runs, the events that have
 *                hooks, the catalog of every event (for adding one), what the policy allows and the settings files that
 *                did not load. Changed by `claude edit-hook --json` with { op, source, event, matcher, hook, target },
 *                written to the user, project or local settings that `source` names
 *   permission   list_permission_rules: the allow, ask and deny rules with where each comes from, the allow rules auto
 *   rules        mode leaves off, the workspace directories and the folder the session started in. Changed by
 *                `claude edit-permission-rules --json` with { op: 'add', rules, behavior, destination } or
 *                { op: 'remove', rule, behavior, source }
 *   memory       get_memory_dialog: the CLAUDE.md files, the memory folders, the memories of the auto-memory folder
 *                and the Auto-memory and Auto-dream switches. The switches are changed by
 *                `claude edit-memory-settings --json` with { autoMemoryEnabled } or { autoDreamEnabled }, written to the
 *                user settings. The memories are read, written and deleted here, as the panel's host does it, and a
 *                CLAUDE.md the dialog lists is created when it does not exist yet, so that a page can open it
 *
 * The program that runs reads its settings files again by itself, so after an edit the dialog is read again until it
 * shows the edit (program-dialogs.js readUntil); when it does not, the answer is marked pending, in the panel's words.
 * attach() adds the calls (CALLS) to a conversation.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { readUntil } = require('./program-dialogs');

const fsp = fs.promises;
/* The panel's limits for an edit's subcommand. */
const EDIT_MS = 30000;
const EDIT_OUTPUT_MAX = 1024 * 1024;
const MEMORY_MAX = 1024 * 1024;
const SETTINGS = Object.freeze(['userSettings', 'projectSettings', 'localSettings']);
const HOOK_OPS = Object.freeze(['add', 'replace', 'remove']);
/* The hook types the panel's form edits. */
const HOOK_TYPES = Object.freeze(['command', 'prompt', 'agent', 'http', 'mcp_tool']);
/* Why the program refuses to touch a settings file, as edit-hook's last line gives it in `refusal.code`. */
const HOOK_REFUSALS = Object.freeze(['unloadable', 'legacy', 'twins', 'not-a-list']);
const BEHAVIORS = Object.freeze(['allow', 'ask', 'deny']);
const MEMORY_SETTINGS = Object.freeze(['autoMemoryEnabled', 'autoDreamEnabled']);
const CALLS = Object.freeze(['hooksInfo', 'editHook', 'permissionRulesInfo', 'addPermissionRules', 'removePermissionRule', 'memoryInfo', 'setMemorySetting',
  'readMemoryFile', 'writeMemoryFile', 'deleteMemoryFile', 'memoryFileToOpen', 'memoryFolderToOpen']);

/* The panel's badge for a hook's source; its lower case with " settings" names the settings file in its sentences. */
const HOOK_BADGES = Object.freeze({ userSettings: 'User', projectSettings: 'Project', localSettings: 'Local', flagSettings: 'Flag', policySettings: 'Managed',
  sessionHook: 'Session', pluginHook: 'Plugin', builtinHook: 'Built-in' });
/* Why the panel shows a hook it cannot change, by the hook's source. */
const HOOK_READ_ONLY = Object.freeze({ policySettings: 'Set by your organization in managed settings.', flagSettings: 'Set for this session by the --settings startup option.',
  pluginHook: 'Defined by a plugin; change it in the plugin.', sessionHook: 'Registered for this session by a skill, an agent, or a goal.', builtinHook: 'Built into Claude Code.' });
const HOOKS_LOCKED = 'Hooks are locked by a managed settings file, so this one cannot be edited here.';
const HOOK_TYPE_FIXED = 'This hook type cannot be edited here.';
/* Where a permission rule or a workspace directory comes from, in the panel's words. */
const RULE_SOURCES = Object.freeze({ userSettings: 'user settings', projectSettings: 'shared project settings', localSettings: 'project local settings',
  flagSettings: 'settings given at startup', policySettings: 'enterprise managed settings', cliArg: 'startup options', command: "a command's configuration", session: 'current session',
  mcpMount: 'Remote Control server mount', toolsNarrowing: 'a limited tool set', mcpServerPolicy: 'MCP server policy', hostCredential: 'cloud-session credential guard' });
/* Why the panel offers no Remove for a rule that is in effect, by the rule's source. */
const RULE_READ_ONLY = Object.freeze({ cliArg: 'Not saved in a settings file.', session: 'Approved for this session only; not saved in a settings file.',
  policySettings: 'Managed by enterprise settings.', flagSettings: 'From a settings file given at startup.', command: 'Granted by a command; change it in the command.' });
/* What the panel says when a subcommand was stopped before it said whether it saved the edit, by why it was stopped. */
const UNCONFIRMED = Object.freeze({ output: "Claude Code's reply was too large to confirm", timeout: 'Claude Code took too long to confirm',
  unexpected: 'Claude Code stopped unexpectedly before it could confirm' });
/* What the panel's Sandbox dialog says when the session reads no settings of this folder (it started where the folder is
   not trusted, with --setting-sources=user): an edit of the project or local settings would not apply. */
const NOT_READ = "This session doesn't read this folder's settings, so changes here wouldn't apply. You can set them in your own settings (~/.claude/settings.json). If you trust this folder later, start a new session.";
const MEMORY_PENDING = "Saved to your user settings, but this session still shows the previous value. A project or managed setting may be overriding it, or the session hasn't picked the change up yet.";
/* The words of the panel's host for a memory file it will not read, write or delete. */
const MEMORY_WORDS = Object.freeze({
  shape: 'Something went wrong with this memory. Close and reopen the dialog.',
  unchecked: 'This memory could not be checked, so nothing was done. Reload the session and try again.',
  unlisted: "This memory is no longer in Claude's list. Close and reopen the dialog to see the current memories.",
  outside: 'This memory is not inside the memory folder, so it cannot be shown or changed here.',
  link: 'This memory is a link or is not a plain file, so it cannot be used here.',
  changed: 'This memory changed after you opened it, so nothing was done.',
  folderChanged: 'The memory folder changed while the memory was being saved or deleted, so nothing was changed. Try again.',
  tooLargeToShow: 'This memory is larger than 1 MB, so it is not shown here. Open in editor shows it.',
  tooLargeToSave: 'The memory is larger than 1 MB, so it was not saved. Shorten it.',
  index: 'MEMORY.md is the index of your memories, not a memory, so it cannot be deleted here.',
  team: 'This memory is shared with your team, so it cannot be deleted here.',
  misplaced: 'The memory file the session reported is not where this workspace keeps it, so no file was created. Reload the session and try again.',
  shapeOfDialog: 'The memory dialog reply was not in the expected shape',
});

const text = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const fail = (message, code, more = {}) => Object.assign(new Error(message), { code, ...more });
const refused = (message, code) => fail(message, code, { kind: 'refused' });
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const hookCount = (n) => `${n} ${n === 1 ? 'hook' : 'hooks'}`;
const settingsWords = (source) => `${(HOOK_BADGES[source] || source).toLowerCase()} settings`;
const unconfirmedWords = (reason, what) => `${UNCONFIRMED[reason] || UNCONFIRMED.unexpected} ${what}`;
const samePath = (a, b) => path.resolve(a) === path.resolve(b);
/* Whether `p` is inside folder `dir` (not `dir` itself), by their spelling. */
const inside = (p, dir) => { const d = path.resolve(dir); return path.resolve(p).startsWith(d.endsWith(path.sep) ? d : d + path.sep); };
const within = (p, dir) => samePath(p, dir) || inside(p, dir);
const realOr = (p) => fsp.realpath(p).catch(() => null);

/* The settings files that did not load, as a dialog's `errors` names them: [{ file, path, message }]. */
function settingsErrorsOf(list) {
  return (Array.isArray(list) ? list : []).filter((e) => plain(e) && (e.message || e.file || e.path)).map((e) => ({ file: text(e.file), path: text(e.path), message: text(e.message) }));
}

/* ---------- Hooks ---------- */

/* Whether the policy keeps every hook from being edited here. */
const hooksLocked = (p) => !!p && (p.disabledByPolicy === true || p.managedOnly === true || p.pluginOnly === true || p.policyUnreadable === true);
const HOOK_ROW_FIELDS = ['sourceLabel', 'type', 'displayText', 'commandText', 'contentLabel', 'condition', 'timeout', 'statusMessage', 'runsOnce', 'runsInBackground', 'pluginName', 'disabled'];

/* Why the panel shows hook `row` but offers no way to change it, '' when it does (or says nothing). */
function hookReadOnly(row, canEdit) {
  if (!row.editable) return row.source === 'pluginHook' && row.pluginName ? `Defined by the ${row.pluginName} plugin; change it in the plugin.` : HOOK_READ_ONLY[row.source] || '';
  if (!canEdit) return HOOKS_LOCKED;
  return HOOK_TYPES.includes(row.type) ? '' : HOOK_TYPE_FIXED;
}

/*
 * The lines the panel shows above the hooks, in its order: the settings files that could not be parsed, managed
 * settings that could not be read, safe and bare mode, and what turns hooks off (a managed settings file, the
 * disableAllHooks setting) or lets only some run (managed-only, plugin-only).
 */
function hookNotices(l) {
  const p = l.policy;
  if (!p) return [];
  const files = new Set(l.errors.map((e) => e.file || e.path)).size;
  const parse = files ? [`${files === 1 ? 'A settings file' : `${files} settings files`} could not be parsed, so hooks defined there are not shown and will not run.`] : [];
  const unreadable = p.policyUnreadable ? ["Your organization's managed settings could not be read, so hooks cannot be edited here."] : [];
  const safe = l.safeMode ? [`Safe mode: hooks from settings files are suspended and will not run this session${l.safeMode.managedHooksStillApply ? ' (managed policy hooks still apply)' : ''}; session hooks created by /goal, agents, and skills still run. Settings edits save but don't load until safe mode is off. ${capital(l.safeMode.exitHint)} to re-enable.`] : [];
  const bare = l.bareMode ? [`Bare mode: hooks from settings files, plugins, and managed policies are disabled and will not run this session; session hooks created by /goal, agents, and skills still run. ${capital(l.bareMode.exitHint)} to re-enable.`] : [];
  const off = l.hooks.filter((h) => h.disabled === true).length;
  if (p.disabledByPolicy) return [...parse, `All hooks are currently disabled by a managed settings file. You have ${hookCount(off)} configured that will not run.`];
  if (p.managedOnly || p.pluginOnly) {
    return [...parse, ...safe, ...bare, p.managedOnly ? 'Only hooks from managed settings can run. Hooks from user, project, local, and flag settings are blocked, and managed hooks are not shown here.'
      : 'Your organization restricts hooks to managed and plugin sources. Hooks from user, project, local, and flag settings will not run, and managed hooks are not shown here.'];
  }
  if (p.allDisabled) {
    return [...parse, ...unreadable, `All hooks are currently disabled by the disableAllHooks setting. You have ${hookCount(off)} configured that will not run.${p.policyHookCount > 0 && !l.bareMode ? ` Hooks from managed settings still run — ${hookCount(p.policyHookCount)}.` : ''}`];
  }
  return [...parse, ...unreadable, ...safe, ...bare];
}

/*
 * get_hooks_listing's answer as a page draws the Hooks dialog:
 *   hooks         [{ event, matcher, source, sourceBadge, sourceLabel, type, displayText, commandText, contentLabel,
 *                 condition, timeout, statusMessage, runsOnce, runsInBackground, pluginName, disabled, editable,
 *                 editableHere, readOnly }]: `editable` { matcher, config } is what an edit names as its target,
 *                 `editableHere` whether the panel offers to edit or remove it, `readOnly` why it does not
 *   events        [{ name, summary, supportsMatcher, hookCount }], the events that have hooks
 *   eventCatalog  every event, for the Add hook form
 *   policy        { disabledByPolicy, managedOnly, pluginOnly, allDisabled, policyHookCount, policyUnreadable }
 *   errors        the settings files that did not load
 *   safeMode, bareMode   { exitHint, ... } when the session runs so
 *   canEdit       whether the panel offers Add hook and edits at all
 *   notices       hookNotices()
 * null for an answer that is not a listing.
 */
function hooksOf(r) {
  if (!plain(r) || !Array.isArray(r.hooks)) return null;
  const q = plain(r.policy) ? r.policy : null;
  const policy = q ? { disabledByPolicy: q.disabledByPolicy === true, managedOnly: q.managedOnly === true, pluginOnly: q.pluginOnly === true, allDisabled: q.allDisabled === true,
    policyHookCount: Number(q.policyHookCount) || 0, ...(q.policyUnreadable === true ? { policyUnreadable: true } : {}) } : null;
  const canEdit = !!policy && !hooksLocked(policy) && Array.isArray(r.eventCatalog);
  const hooks = r.hooks.filter((h) => plain(h) && typeof h.event === 'string').map((h) => {
    const row = { event: h.event, matcher: text(h.matcher), source: text(h.source) };
    row.sourceBadge = HOOK_BADGES[row.source] || row.source;
    for (const k of HOOK_ROW_FIELDS) if (h[k] !== undefined && h[k] !== null) row[k] = copy(h[k]);
    if (plain(h.editable) && plain(h.editable.config)) row.editable = { matcher: text(h.editable.matcher), config: copy(h.editable.config) };
    row.editableHere = !!row.editable && canEdit && HOOK_TYPES.includes(row.type);
    row.readOnly = hookReadOnly(row, canEdit);
    return row;
  });
  const events = (list) => (Array.isArray(list) ? list : []).filter((e) => plain(e) && typeof e.name === 'string')
    .map((e) => ({ name: e.name, summary: text(e.summary), supportsMatcher: e.supportsMatcher === true, ...(Number.isFinite(e.hookCount) ? { hookCount: e.hookCount } : {}) }));
  const out = { hooks, events: events(r.events), eventCatalog: events(r.eventCatalog), policy, errors: settingsErrorsOf(r.errors), canEdit };
  if (plain(r.safeMode)) out.safeMode = { managedHooksStillApply: r.safeMode.managedHooksStillApply === true, exitHint: text(r.safeMode.exitHint) };
  if (plain(r.bareMode)) out.bareMode = { exitHint: text(r.bareMode.exitHint) };
  out.notices = hookNotices(out);
  return out;
}

/* A Hooks dialog edit as the panel sends one, or null: { op, source, event, matcher, hook } to add, with
   target { event, matcher, hook } (the row's editable) to replace, and { op, source, event, target } to remove. */
function hookEditOf(e) {
  if (!plain(e) || !HOOK_OPS.includes(e.op) || !SETTINGS.includes(e.source) || typeof e.event !== 'string' || !e.event || e.event.length > 200) return null;
  if (e.matcher !== undefined && typeof e.matcher !== 'string') return null;
  const out = { op: e.op, source: e.source, event: e.event };
  if (e.op !== 'remove') {
    if (!plain(e.hook) || typeof e.hook.type !== 'string') return null;
    out.matcher = text(e.matcher);
    out.hook = copy(e.hook);
  } else if (e.matcher !== undefined) out.matcher = e.matcher;
  if (e.op !== 'add') {
    const t = e.target;
    if (!plain(t) || typeof t.event !== 'string' || (t.matcher !== undefined && typeof t.matcher !== 'string') || !plain(t.hook)) return null;
    out.target = { event: t.event, matcher: text(t.matcher), hook: copy(t.hook) };
  }
  return JSON.stringify(out).length > 200000 ? null : out;
}

/* A hook as the panel compares two: JSON with sorted keys, an HTTP hook's header values left out (they are kept
   from the file when the form does not retype them). */
const sortedJson = (v) => JSON.stringify(v, (k, x) => (plain(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
function hookKey(h) {
  if (!plain(h) || h.type !== 'http' || !plain(h.headers)) return sortedJson(h);
  const { headers, ...rest } = h;
  const keys = Object.keys(headers);
  return sortedJson(keys.length === 0 ? rest : { ...rest, headers: Object.fromEntries(keys.map((k) => [k, ''])) });
}
/* The hook edit `e` writes: an HTTP hook replaced without headers keeps the target's. */
function hookWritten(e) {
  const h = e.hook;
  if (h === undefined) return undefined;
  const t = e.target && e.target.hook;
  return e.op === 'replace' && h.type === 'http' && !('headers' in h) && plain(t) && t.type === 'http' && plain(t.headers) ? { ...h, headers: t.headers } : h;
}
/* Whether `listing` (get_hooks_listing's answer, or hooksOf()'s) has an editable hook of `where` that is `key`. */
const hookListed = (listing, where, key) => !!listing && Array.isArray(listing.hooks) && listing.hooks.some((r) => r && r.event === where.event && r.source === where.source
  && plain(r.editable) && r.editable.matcher === where.matcher && hookKey(r.editable.config) === key);
/* Whether replace `e` leaves the hook as it was. */
function hookUnchanged(e) {
  const t = e.target;
  const h = hookWritten(e);
  return e.op === 'replace' && t !== undefined && h !== undefined && t.event === e.event && (t.matcher || '') === (e.matcher || '') && hookKey(t.hook) === hookKey(h);
}
/* Whether `listing` shows edit `e`: the hook removed, added, or replaced by the new one. */
function hookShows(listing, e) {
  const t = e.target;
  const gone = t === undefined || !hookListed(listing, { event: t.event, matcher: t.matcher || '', source: e.source }, hookKey(t.hook));
  if (e.op === 'remove') return gone;
  const h = hookWritten(e);
  if (h === undefined) return false;
  const there = hookListed(listing, { event: e.event, matcher: e.matcher || '', source: e.source }, hookKey(h));
  if (e.op === 'add') return there;
  return there && (hookUnchanged(e) || gone);
}

/* The program's words for a failed hook edit as the panel shows them: without "edit_hook: ", a source named as its
   settings, the first letter capital. */
function hookWords(said) {
  if (!said) return 'Couldn’t save the hook';
  let t = said.replace(/^edit_hook(: | )/, '');
  for (const [k, v] of Object.entries(HOOK_BADGES)) t = t.split(k).join(`${v.toLowerCase()} settings`);
  return capital(t);
}

/* The program's refusal of hook edit `e` (edit-hook's last line `refusal`) in the panel's words. */
function hookRefusalWords(refusal, e) {
  const file = `the ${settingsWords(e.source)} file`;
  const done = e.op === 'remove' ? 'removed' : 'saved';
  switch (refusal.code) {
    case 'unloadable': return `${capital(file)} could not be loaded, so the hook could not be ${done}.`;
    case 'legacy': return "This hook lives in this folder's own settings.local.json, which the dialog cannot edit.";
    case 'twins': return `More than one identical hook is in ${file}, so the dialog cannot tell which one to change.`;
    default: return `The ${e.event} entry in ${file} is not a list, so the hook could not be ${done}.`;
  }
}

/* The last line of a subcommand's output when it is a JSON object, else null. */
function lastLine(stdout) {
  const lines = text(stdout).trim().split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    try { const r = JSON.parse(lines[i]); return plain(r) ? r : null; } catch (_) { /* not that line */ }
  }
  return null;
}
/* edit-hook's refusal { code, file }, or null. */
function hookRefusalOf(stdout) {
  const r = lastLine(stdout);
  const f = r && r.refusal;
  return plain(f) && typeof f.file === 'string' && HOOK_REFUSALS.includes(f.code) ? { code: f.code, file: f.file } : null;
}

/* hooksOf() after edit `e`: as it is when it shows the edit, else pending with the panel's words. */
function hookSettled(listing, e, { shown, unconfirmed }) {
  if (shown) return listing;
  const remove = e.op === 'remove';
  const notice = unconfirmed ? `${unconfirmedWords(unconfirmed, remove ? 'the removal' : 'the save')}. Try again, or go back to the list to see whether the hook was ${remove ? 'removed' : 'saved'}.`
    : `${remove ? 'Removed from' : 'Saved to'} ${settingsWords(e.source)}. If the change isn’t shown yet, Claude Code is still re-reading its settings. Reopen this dialog to check.`;
  return { ...listing, pending: true, ...(unconfirmed ? { unconfirmed } : {}), notice };
}

/* ---------- Permission rules ---------- */

function ruleRowOf(x) {
  const row = { behavior: x.behavior, source: text(x.source), rule: x.rule, editability: text(x.editability), sourceLabel: RULE_SOURCES[x.source] || text(x.source) };
  if (plain(x.description)) {
    const d = x.description;
    row.description = { prefix: text(d.prefix), ...(typeof d.emphasis === 'string' ? { emphasis: d.emphasis } : {}), ...(typeof d.suffix === 'string' ? { suffix: d.suffix } : {}) };
  }
  if (x.notInEffect === true) row.notInEffect = true;
  row.readOnly = row.notInEffect || row.editability === 'persistent' ? '' : RULE_READ_ONLY[row.source] || 'Read-only.';
  return row;
}
const rulesIn = (list) => (Array.isArray(list) ? list : []).filter((x) => plain(x) && BEHAVIORS.includes(x.behavior) && typeof x.rule === 'string').map(ruleRowOf);

/*
 * list_permission_rules's state as a page draws the Permission rules dialog:
 *   rules                 [{ behavior, source, sourceLabel, rule, description, editability, notInEffect, readOnly,
 *                         removable }], `description` { prefix, emphasis, suffix } the program's reading of the rule,
 *                         `readOnly` why the panel offers no Remove, `removable` whether it does
 *   offInAutoMode         the allow rules auto mode leaves off, in the same shape, when the program gives them
 *   workspaceDirectories  [{ path, source, sourceLabel }], after `originalCwd`, the folder the session started in
 *   managedOnly           whether managed settings allow only managed rules
 *   errors                the settings files that did not load
 *   canEdit               whether the panel offers Add rule and Remove
 * null for an answer that is not one.
 */
function rulesOf(state) {
  if (!plain(state) || !Array.isArray(state.rules)) return null;
  const managedOnly = state.managedOnly === true;
  const out = { rules: rulesIn(state.rules) };
  if (Array.isArray(state.offInAutoMode)) out.offInAutoMode = rulesIn(state.offInAutoMode);
  out.workspaceDirectories = (Array.isArray(state.workspaceDirectories) ? state.workspaceDirectories : []).filter((d) => plain(d) && typeof d.path === 'string')
    .map((d) => ({ path: d.path, source: text(d.source), sourceLabel: RULE_SOURCES[d.source] || text(d.source) }));
  out.originalCwd = text(state.originalCwd);
  out.managedOnly = managedOnly;
  out.errors = settingsErrorsOf(state.errors);
  out.canEdit = !managedOnly;
  for (const r of [...out.rules, ...(out.offInAutoMode || [])]) r.removable = out.canEdit && !r.notInEffect && r.editability === 'persistent';
  return out;
}

/* An add as the panel's host takes one: 1 to 100 rules of at most 10000 characters, a behavior and a settings file. */
function ruleAddOf(rules, behavior, destination) {
  if (!Array.isArray(rules) || rules.length < 1 || rules.length > 100 || rules.some((r) => typeof r !== 'string' || r.length > 10000)) return null;
  return BEHAVIORS.includes(behavior) && SETTINGS.includes(destination) ? { rules: rules.slice(), behavior, destination } : null;
}
function ruleRemoveOf(rule, behavior, source) {
  return typeof rule === 'string' && rule && rule.length <= 10000 && BEHAVIORS.includes(behavior) && SETTINGS.includes(source) ? { rule, behavior, source } : null;
}
const everyRule = (s) => (plain(s) ? [...(Array.isArray(s.rules) ? s.rules : []), ...(Array.isArray(s.offInAutoMode) ? s.offInAutoMode : [])] : []);
const ruleThere = (s, { rule, behavior, source }) => everyRule(s).some((g) => g && g.behavior === behavior && g.source === source && g.rule === rule);
/* Whether state `s` shows the add: every rule the program stored (or, when it said none, that the rules changed). */
function rulesAdded(s, before, want, behavior, destination) {
  if (want.length) return want.every((rule) => ruleThere(s, { rule, behavior, source: destination }));
  return sortedJson(everyRule(s)) !== sortedJson(everyRule(before));
}
/* edit-permission-rules's last line: { warnings, stored }. */
function storedOf(stdout) {
  const r = lastLine(stdout);
  return { warnings: strings(r && r.warnings), stored: strings(r && r.stored) };
}

/* rulesOf() after an add or a removal: pending with the panel's words when the session does not show it yet. */
function rulesSettled(state, { shown, unconfirmed, op, behavior, where }) {
  if (shown) return state;
  const add = op === 'add';
  let notice;
  if (unconfirmed) notice = `${unconfirmedWords(unconfirmed, add ? 'the save' : 'the removal')}. ${add ? 'If the rule is not shown after you reopen this dialog, try again.' : 'If the rule is still shown after you reopen this dialog, try again.'}`;
  else if (!add) notice = `Removed from ${RULE_SOURCES[where]}. If the rule is still shown, Claude Code is still re-reading its settings; reopen this dialog to check.`;
  else {
    const why = behavior !== 'allow' ? '.' : state && state.offInAutoMode ? ', or it ignores this rule.' : ', or it ignores this rule (in auto permission mode, allow rules for risky commands are not applied).';
    notice = `Saved to ${RULE_SOURCES[where]}. Not listed yet: this session is still re-reading its settings (reopen this dialog to check)${why}`;
  }
  return { ...state, pending: true, ...(unconfirmed ? { unconfirmed } : {}), notice };
}

/* ---------- Memory ---------- */

/* The auto-memory folder's state: 'active' unless the program says it is not used (moved) or not yet known. */
function folderStateOf(r) {
  const m = r && r.auto_memory;
  if (m === undefined) return 'active';
  if (!plain(m)) return 'unknown';
  const s = m.folder_state;
  if (s === undefined) return 'active';
  if (s === 'moved') return 'inactive';
  return s === 'active' || s === 'inactive' ? s : 'unknown';
}
/* What the panel writes under a CLAUDE.md row. */
function fileWords(f) {
  if (f.exists === false) return f.kind === 'user' ? `Create ${f.path}` : 'Create ./CLAUDE.md';
  if (f.kind === 'project-alt') return 'Alternate project file';
  if (f.kind === 'local') return 'Local, not checked in';
  return text(f.description);
}
const isIndex = (m) => m.name === 'MEMORY.md';
const isTeam = (m) => /^team[/\\]/.test(m.name.toLowerCase());

/*
 * get_memory_dialog's answer as a page draws the Memory dialog:
 *   files        [{ kind, path, label, description, exists, shownDescription }], the CLAUDE.md files of the
 *                Instructions view (`kind` user, project, local, project-alt or other)
 *   folders      [{ kind, path, label, description }], `kind` auto or team
 *   memories     [{ name, path, description, type, modifiedMs, index, team, deletable }], null while auto-memory is
 *                off; `index` for MEMORY.md, `deletable` as the panel offers Delete
 *   autoMemory   { enabled, toggleable, status, folderState }, `folderState` 'moved' when the memories are kept in a
 *                Claude account instead
 *   autoDream    { shown, enabled, toggleable, status, detail }, a row of its own only when `shown`
 *   chatMemory   { url, label, description } or null
 * null for an answer that is not one.
 */
function memoryOf(r) {
  if (!plain(r) || !Array.isArray(r.files) || !Array.isArray(r.folders) || !plain(r.auto_memory) || !plain(r.auto_dream)) return null;
  const files = r.files.filter((f) => plain(f) && typeof f.path === 'string').map((f) => ({ kind: text(f.kind), path: f.path, label: text(f.label), description: text(f.description),
    exists: f.exists !== false, shownDescription: fileWords(f) }));
  const folders = r.folders.filter((f) => plain(f) && typeof f.path === 'string').map((f) => ({ kind: text(f.kind), path: f.path, label: text(f.label), description: text(f.description) }));
  const memories = Array.isArray(r.memories) ? r.memories.filter((m) => plain(m) && typeof m.name === 'string' && typeof m.path === 'string').map((m) => {
    const row = { name: m.name, path: m.path, description: m.description === null || m.description === undefined ? null : text(m.description),
      type: m.type === null || m.type === undefined ? null : text(m.type), modifiedMs: Number(m.modified_ms) || 0 };
    if (isIndex(m)) row.index = true;
    if (isTeam(m)) row.team = true;
    row.deletable = !row.index && !row.team;
    return row;
  }) : null;
  const a = r.auto_memory;
  const d = r.auto_dream;
  return {
    files, folders, memories,
    autoMemory: { enabled: a.enabled === true, toggleable: a.toggleable === true, status: text(a.status), folderState: text(a.folder_state) || 'active' },
    autoDream: { shown: d.shown === true, enabled: d.enabled === true, toggleable: d.toggleable === true, status: text(d.status), detail: text(d.detail) },
    chatMemory: plain(r.chat_memory) && typeof r.chat_memory.url === 'string' ? { url: r.chat_memory.url, label: text(r.chat_memory.label), description: text(r.chat_memory.description) } : null,
  };
}
/* Whether dialog `d` shows switch `setting` as `enabled`. */
const memoryShows = (d, setting, enabled) => plain(d) && plain(d.auto_memory) && plain(d.auto_dream) && (setting === 'autoMemoryEnabled' ? d.auto_memory.enabled : d.auto_dream.enabled) === enabled;
function memorySettled(dialog, { shown, unconfirmed }) {
  if (shown) return dialog;
  return { ...dialog, pending: true, ...(unconfirmed ? { unconfirmed } : {}),
    notice: unconfirmed ? `${unconfirmedWords(unconfirmed, 'the change')}, and this session still shows the previous value. The switch shows what this session has now; try again, or reopen this dialog to check.` : MEMORY_PENDING };
}

/* A memory file's version, as the panel's host compares the file read with the file changed: { dev, ino, mtimeNs, size }. */
const versionOf = (st) => ({ dev: String(st.dev), ino: String(st.ino), mtimeNs: String(st.mtimeNs), size: Number(st.size) });
const versionShape = (v) => plain(v) && typeof v.dev === 'string' && typeof v.ino === 'string' && typeof v.mtimeNs === 'string' && typeof v.size === 'number';
const sameVersion = (a, b) => (a.dev === b.dev || a.dev === '0' || b.dev === '0') && a.ino === b.ino && a.mtimeNs === b.mtimeNs && a.size === b.size;

/*
 * A memory's text with the `modified:` line of its front matter set to `iso`, as the panel's host saves one; the text
 * as it is when the front matter has no such line, or more than one, at its top level or under `metadata:`.
 */
function stampModified(content, iso) {
  const m = /^(---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/.exec(content);
  if (!m) return content;
  const [, open, body, close] = m;
  const eol = open.includes('\r\n') ? '\r\n' : '\n';
  const lines = body.split(/\r?\n/);
  const at = lines.flatMap((l, i) => (/^(\s*)modified\s*:.*$/.test(l) && topOrMetadata(lines, i) ? [i] : []));
  if (at.length !== 1) return content;
  const indent = /^(\s*)/.exec(lines[at[0]])[1];
  return open + lines.map((l, i) => (i === at[0] ? `${indent}modified: ${iso}` : l)).join(eol) + close + content.slice(open.length + body.length + close.length);
}
function topOrMetadata(lines, i) {
  const n = /^\s*/.exec(lines[i])[0].length;
  if (n === 0) return true;
  for (let r = i - 1; r >= 0; r--) {
    if (lines[r].trim() === '') continue;
    if (/^\s*/.exec(lines[r])[0].length < n) return /^metadata\s*:\s*$/.test(lines[r]);
  }
  return false;
}
/* The memories a line of MEMORY.md links to, as paths in folder `dir`: relative links to .md files, none with "..". */
function indexLinks(line, dir) {
  return [...line.matchAll(/\]\(([^()\n]+?\.md)\)/gi)].map((m) => m[1].trim())
    .filter((n) => !path.isAbsolute(n) && !/^[a-z][a-z0-9+.-]*:/i.test(n) && !n.split(/[\\/]/).includes('..')).map((n) => path.join(dir, n));
}

/*
 * A memory folder this host can show: { kind: 'ok', path } (its real path), { kind: 'missing' } for one not made yet,
 * or null. It is inside the Claude Code folder `configHome` when it is spelled so, else inside the conversation's
 * folder `cwd`.
 */
async function memoryFolderOf(p, { cwd, configHome }) {
  if (typeof p !== 'string' || !path.isAbsolute(p) || p.includes('\0')) return null;
  const home = configHome ? await realOr(configHome) : null;
  const base = configHome && (inside(p, configHome) || (home && inside(p, home))) ? home : await realOr(cwd || '/');
  if (!base) return null;
  let real;
  try { real = await fsp.realpath(p); } catch (e) {
    if (!e || e.code !== 'ENOENT') return null;
    let up = path.dirname(path.resolve(p));
    let r = null;
    for (; ; up = path.dirname(up)) { r = await realOr(up); if (r || path.dirname(up) === up) break; }
    return r && within(r, base) ? { kind: 'missing' } : null;
  }
  if (!within(real, base)) return null;
  const st = await fsp.stat(real).catch(() => null);
  return st && st.isDirectory() ? { kind: 'ok', path: real } : null;
}

/* The listed memory `row` of dialog `d` checked as the panel's host checks it: { listed, index, file, spelled }. */
async function vettedMemory(d, row, opts) {
  if (!plain(row) || typeof row.name !== 'string' || typeof row.path !== 'string') throw refused(MEMORY_WORDS.shape, 'invalid');
  if (!path.isAbsolute(row.path) || row.path.includes('\0')) throw refused(`${row.path} is not an absolute memory file path`, 'invalid');
  if (folderStateOf(d) !== 'active') throw refused(MEMORY_WORDS.unchecked, 'unchecked');
  const listed = plain(d) && Array.isArray(d.memories) ? d.memories.find((m) => m && m.path === row.path) : undefined;
  const folder = plain(d) && Array.isArray(d.folders) ? d.folders.find((f) => f && f.kind === 'auto' && typeof f.path === 'string') : undefined;
  if (!listed || !folder) throw refused(MEMORY_WORDS.unlisted, 'unlisted');
  const file = await realOr(row.path);
  if (!file) throw refused(MEMORY_WORDS.unchecked, 'unchecked');
  const f = await memoryFolderOf(folder.path, opts);
  if (!f || f.kind !== 'ok' || !inside(row.path, folder.path) || !inside(file, f.path)) throw refused(MEMORY_WORDS.outside, 'outside');
  const index = d.memories.find((m) => m && m.name === 'MEMORY.md' && typeof m.path === 'string' && samePath(m.path, path.join(folder.path, 'MEMORY.md')));
  return { listed, index, file, spelled: row.path };
}

/* Opens listed memory `file` (spelled `spelled`) to read it: a plain file, not a link, of `version` when one is given,
   of at most 1 MB; { handle, version, stat }. */
async function openListed(file, spelled, version) {
  const h = await fsp.open(file, fs.constants.O_RDONLY | (process.platform === 'win32' ? 0 : fs.constants.O_NOFOLLOW || 0));
  try {
    const st = await h.stat({ bigint: true });
    const ls = await fsp.lstat(spelled, { bigint: true });
    if (!st.isFile() || st.nlink !== 1n || ls.isSymbolicLink() || ls.dev !== st.dev || ls.ino !== st.ino) throw refused(MEMORY_WORDS.link, 'link');
    const v = versionOf(st);
    if (version !== undefined && !sameVersion(v, version)) throw refused(MEMORY_WORDS.changed, 'changed');
    if (st.size > BigInt(MEMORY_MAX)) throw refused(MEMORY_WORDS.tooLargeToShow, 'too-large');
    return { handle: h, version: v, stat: st };
  } catch (e) { await h.close(); throw e; }
}

/* A folder's identity, to tell it was not replaced while a memory in it was written; refused when it is not a folder. */
async function folderIdOf(dir) {
  const st = await fsp.lstat(dir, { bigint: true }).catch(() => null);
  if (!st || !st.isDirectory()) throw refused(MEMORY_WORDS.folderChanged, 'folder-changed');
  return `${st.dev}:${st.ino}`;
}
/* Writes `content` to `name` in folder `dir` through a new file there, renamed over it while the folder is `id`. */
async function replaceIn(dir, name, content, id, mode) {
  const tmp = path.join(dir, `.${crypto.randomUUID()}.tmp`);
  const h = await fsp.open(tmp, 'wx', mode || 0o600);
  try { await h.writeFile(content, 'utf8'); await h.sync().catch(() => {}); } finally { await h.close(); }
  try {
    if (await folderIdOf(dir) !== id) throw refused(MEMORY_WORDS.folderChanged, 'folder-changed');
    await fsp.rename(tmp, path.join(dir, name));
  } catch (e) {
    await fsp.unlink(tmp).catch(() => {});
    throw e;
  }
}

/* The text of listed memory `row` of dialog `d`: { content, version, editable }, `editable` false for one that is not
   UTF-8 (shown, but only an editor changes it). */
async function readMemory(d, row, opts) {
  const v = await vettedMemory(d, row, opts);
  const { handle, version } = await openListed(v.file, v.spelled);
  try {
    const buf = await handle.readFile();
    try { return { content: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf), version, editable: true }; } catch (_) { return { content: buf.toString('utf8'), version, editable: false }; }
  } finally { await handle.close(); }
}

/* Saves `content` as listed memory `row` of dialog `d`, read at `version`; its `modified:` line set to `now`.
   { content, version } as it was saved. */
async function writeMemory(d, row, content, version, opts, now = new Date()) {
  if (typeof content !== 'string' || !versionShape(version)) throw refused(MEMORY_WORDS.shape, 'invalid');
  if (Buffer.byteLength(content, 'utf8') > MEMORY_MAX) throw refused(MEMORY_WORDS.tooLargeToSave, 'too-large');
  const v = await vettedMemory(d, row, opts);
  const dir = path.dirname(v.file);
  const id = await folderIdOf(dir);
  const { handle, stat } = await openListed(v.file, v.spelled, version);
  await handle.close();
  const saved = stampModified(content, now.toISOString());
  await replaceIn(dir, path.basename(v.file), saved, id, Number(stat.mode) & 0o777);
  return { content: saved, version: versionOf(await fsp.lstat(v.file, { bigint: true })) };
}

/* Deletes listed memory `row` of dialog `d`, read at `version`, and the lines of MEMORY.md that link to it alone:
   {} or { indexError } when MEMORY.md still says something of it. */
async function deleteMemory(d, row, version, opts) {
  if (!versionShape(version)) throw refused(MEMORY_WORDS.shape, 'invalid');
  const v = await vettedMemory(d, row, opts);
  if (isIndex(v.listed)) throw refused(MEMORY_WORDS.index, 'index');
  if (isTeam(v.listed)) throw refused(MEMORY_WORDS.team, 'team');
  const dir = path.dirname(v.file);
  const id = await folderIdOf(dir);
  const { handle } = await openListed(v.file, v.spelled, version);
  await handle.close();
  const ls = await fsp.lstat(v.spelled, { bigint: true });
  if (ls.isSymbolicLink() || !sameVersion(versionOf(ls), version)) throw refused(MEMORY_WORDS.changed, 'changed');
  if (await folderIdOf(dir) !== id) throw refused(MEMORY_WORDS.folderChanged, 'folder-changed');
  await fsp.unlink(v.file);
  let partly = false;
  if (v.index) {
    try {
      const idx = await readMemory(d, v.index, opts);
      const next = idx.content.replace(/[^\r\n]*(?:\r\n|\r|\n)?/g, (line) => {
        const links = indexLinks(line, path.dirname(v.index.path));
        if (!links.some((l) => samePath(l, v.spelled))) return line;
        if (links.length === line.split('](').length - 1 && links.every((l) => samePath(l, v.spelled))) return '';
        partly = true;
        return line;
      });
      if (next !== idx.content) {
        if (!idx.editable) throw new Error('MEMORY.md is not UTF-8');
        await writeMemory(d, v.index, next, idx.version, opts);
      }
    } catch (_) { partly = true; }
  }
  return partly ? { indexError: `The memory was deleted, but MEMORY.md could not be fully updated, so open MEMORY.md and remove what it still says about "${v.listed.name.replaceAll('"', '')}".` } : {};
}

/* A CLAUDE.md that exists, as the panel's host opens one: its real path. */
async function existingInstructions(p, { cwd, configHome }) {
  const st = await fsp.stat(p).catch(() => null);
  if (configHome && inside(p, configHome)) {
    if (!st || !st.isFile()) throw refused(`${p} is not an openable memory file (network path, missing, or not a regular file)`, 'not-a-file');
    return fsp.realpath(p);
  }
  if (!st || !st.isFile()) throw refused(`${p} is not an openable memory file (network path, or non-file)`, 'not-a-file');
  const real = await fsp.realpath(p);
  const work = await realOr(cwd || '/');
  if (inside(p, cwd || '/') || (work && inside(p, work))) {
    const ls = await fsp.lstat(real);
    if (!work || !inside(real, work) || ls.nlink !== 1) throw refused(`${p} is not an openable memory file (symlink outside the workspace, hardlink, or non-file)`, 'not-a-file');
  }
  return real;
}

/*
 * The CLAUDE.md of `row` (a file of the dialog) for a page to open: { path, created }. The user's and the project's
 * are created empty when they do not exist yet, where the program keeps them (the Claude Code folder, the conversation's
 * folder); the others must exist.
 */
async function instructionsFileOf(row, opts) {
  const { cwd, configHome } = opts;
  if (!plain(row) || typeof row.path !== 'string' || !path.isAbsolute(row.path) || row.path.includes('\0')) throw refused(`${plain(row) ? text(row.path) : ''} is not an absolute memory file path`, 'invalid');
  if (row.kind !== 'user' && row.kind !== 'project') return { path: await existingInstructions(row.path, opts), created: false };
  const expected = row.kind === 'user' ? path.join(configHome || '', 'CLAUDE.md') : path.join(cwd || '', 'CLAUDE.md');
  if ((row.kind === 'user' && !configHome) || (row.kind === 'project' && !cwd) || !samePath(row.path, expected)) throw refused(MEMORY_WORDS.misplaced, 'misplaced');
  const dir = path.dirname(expected);
  if (row.kind === 'user') await fsp.mkdir(dir, { recursive: true });
  const realDir = await realOr(dir);
  const base = row.kind === 'user' ? realDir : await realOr(cwd);
  if (!realDir || !base || !within(realDir, base)) {
    throw refused(`${expected} is not inside the session's workspace, or its directory does not exist yet (a symlinked directory, or a config directory Claude has not created).`, 'outside');
  }
  const file = path.join(realDir, 'CLAUDE.md');
  let created = false;
  try { await (await fsp.open(file, 'wx', 0o644)).close(); created = true; } catch (e) { if (!e || e.code !== 'EEXIST') throw e; }
  const real = await realOr(file);
  const st = real ? await fsp.lstat(real).catch(() => null) : null;
  if (!st || !st.isFile() || st.nlink !== 1 || !within(real, base)) throw refused(`${file} exists but is not an openable memory file (symlink outside the workspace, hardlink, or non-file)`, 'not-a-file');
  return { path: real, created };
}

/* The memory folder of `row` (a folder of the dialog) for a page to open: { path } (its real path), or
   { path, missing: true, notice } with the panel's words for one Claude has not made yet. */
async function memoryFolderToOpen(row, opts) {
  const p = plain(row) ? row.path : undefined;
  const f = await memoryFolderOf(p, opts);
  if (!f) throw refused(`${text(p)} is not a memory folder this host can show (network path, or not a directory)`, 'not-a-folder');
  if (f.kind === 'ok') return { path: f.path };
  const name = row.kind === 'auto' ? 'The auto-memory folder' : row.kind === 'team' ? 'The team memory folder' : `The memory folder “${path.basename(path.resolve(p))}”`;
  return { path: p, missing: true, notice: `${name} doesn’t exist yet. Claude creates it on first use.` };
}

/* ---------- Subcommands and the calls ---------- */

/*
 * Runs `claude <subcommand> --json` with `input` as JSON on its input, through `launch(args)` and `run` (plugin-ops.js
 * runCommand's shape): { code, stdout, stderr } when it ended, `failed` when not with 0, or { unconfirmed } ('output',
 * 'timeout', 'unexpected') when it was stopped before it said.
 */
async function runSubcommand({ launch, run, cwd, subcommand, input }) {
  const l = launch([subcommand, '--json']);
  if (!l) throw fail('No Claude Code program was found.', 'unavailable');
  const env = { ...l.env };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_CHILD_SESSION', 'TRACEPARENT', 'TRACESTATE']) delete env[k];
  let r;
  try { r = await run(l.command, l.args, { cwd, env, timeout: EDIT_MS, stdin: JSON.stringify(input), maxBuffer: EDIT_OUTPUT_MAX }); } catch (e) { throw fail(String((e && e.message) || e), 'unavailable'); }
  if (r.tooLarge) return { unconfirmed: 'output', stdout: '' };
  if (r.timedOut) return { unconfirmed: 'timeout', stdout: text(r.stdout) };
  if (typeof r.code !== 'number') return { unconfirmed: 'unexpected', stdout: text(r.stdout) };
  return { code: r.code, stdout: text(r.stdout), stderr: text(r.stderr), failed: r.code !== 0 };
}
/* What the program said of a failed subcommand, as the panel's host shows it, or its words for `what` when it said nothing. */
function saidOf(r, what) {
  const s = text(r.stderr).replace(/\u001B\[[0-9;]*m/g, '').replace(/[ \t]*[\t\v\f\n\r\u0085\u2028\u2029]+[ \t]*/g, ' ').trim().replace(/^Error:\s*/, '');
  return s || `Claude Code could not save ${what} (exit code ${r.code}).`;
}
/* The failure code of a subcommand's last line (edit-hook's `code`, edit-permission-rules's `refusal`), or ''. */
function codeOf(stdout) {
  const r = lastLine(stdout);
  return r && typeof r.code === 'string' && r.code ? r.code : r && typeof r.refusal === 'string' && r.refusal ? r.refusal : '';
}

/* Whether the conversation in folder `cwd` runs a program that started in `original`, so that a subcommand run in
   `cwd` would change another folder's settings than the session reads. */
async function folderMoved({ source, cwd, original }) {
  if (source === 'userSettings' || !original || !cwd) return false;
  const real = await realOr(cwd);
  if (real === null) return false;
  if ([cwd, real].some((u) => samePath(u, original))) return false;
  return (await realOr(original)) !== real;
}

/*
 * Adds the calls of CALLS to conversation `c`. deps:
 *   ask(subtype)      Promise of the answer of `c`'s program to a control request, the program started when it does not run
 *   queued(fn)        runs `fn` after the edits of `c` before it, as the panel queues them
 *   launch()          Promise of launch(args) of `c`'s channel in its folder (extras.js launcher)
 *   run               runs a command line (plugin-ops.js runCommand)
 *   configHome()      the Claude Code folder of `c`'s channel
 *   log(line)
 *   tries, every      how often and how long the dialog is read again after an edit (program-dialogs.js readUntil)
 *
 *   hooksInfo()                         Promise of hooksOf(), or { error }
 *   editHook(edit)                      Promise of hooksOf() once it shows `edit` (hookEditOf()), pending with
 *                                       `notice` (and `unconfirmed`) when it does not yet; rejects with the panel's
 *                                       words, `detail` the program's own and `code` its failure code, and for a
 *                                       settings file the program will not change `result: { refusal: { code, file } }`
 *   permissionRulesInfo()               Promise of rulesOf(), or { error }
 *   addPermissionRules(rules, behavior, destination)    Promise of rulesOf() once it lists them, with `warnings` when
 *                                       the program gave some; pending as above
 *   removePermissionRule(rule, behavior, source)        the same once the rule is gone
 *   memoryInfo()                        Promise of memoryOf(), or { error }
 *   setMemorySetting(setting, enabled)  Promise of memoryOf() once the switch (autoMemoryEnabled, autoDreamEnabled)
 *                                       shows `enabled`; pending as above. A switch the panel does not offer (one
 *                                       that is not toggleable, Auto-dream while the dialog does not show it) is
 *                                       refused with code 'locked', in the program's words for its state
 *   readMemoryFile(row)                 Promise of { content, version, editable } of a memory of memoryOf()
 *   writeMemoryFile(row, content, version)   Promise of { content, version } as saved
 *   deleteMemoryFile(row, version)      Promise of memoryOf() after it, with `indexError` when MEMORY.md still says
 *                                       something of it
 *   memoryFileToOpen(row)               Promise of { path, created } of a CLAUDE.md of memoryOf() for a page to open
 *   memoryFolderToOpen(row)             Promise of { path } or { path, missing, notice } of a memory folder
 * A call the panel would not make rejects with `code` 'invalid' (and kind 'refused'); an edit of the project or local
 * settings in a session that does not read them ('not-read'), or of one that moved to another folder ('moved'), is
 * refused before anything is written.
 */
function attach(c, { ask, queued, launch, run, configHome = () => '', log = () => {}, tries, every } = {}) {
  const errorOf = (e) => ({ error: String((e && e.message) || e || 'Claude Code did not answer.') });
  const opts = () => ({ cwd: c.cwd, configHome: configHome() });
  const again = async (read, shows, before) => {
    try { return await readUntil(read, shows, { ...(tries !== undefined ? { tries } : {}), ...(every !== undefined ? { every } : {}) }); } catch (e) {
      log(`the dialog could not be read again after an edit: ${(e && e.message) || e}`);
      return { value: before, shown: false };
    }
  };
  const edit = async (subcommand, input) => runSubcommand({ launch: await launch(), run, cwd: c.cwd, subcommand, input });
  const stateOf = async () => { const r = await ask('list_permission_rules'); return r && plain(r.state) ? r.state : {}; };
  /* Whether the session reads settings file `source`, as the program says of its setting sources in get_sandbox_dialog. */
  const reads = async (source) => {
    let s;
    try { s = (await ask('get_sandbox_dialog') || {}).setting_sources; } catch (_) { return true; }
    return typeof s !== 'string' || s.split(',').includes(source === 'projectSettings' ? 'project' : 'local');
  };
  const guard = async (source, what, original) => {
    if (source === 'userSettings') return;
    if (!(await reads(source))) throw refused(NOT_READ, 'not-read');
    let o = original;
    if (o === undefined) {
      try { o = text((await stateOf()).originalCwd); } catch (e) { log(`the session's folder could not be read, so the ${what} are changed without that check: ${(e && e.message) || e}`); return; }
    }
    if (await folderMoved({ source, cwd: c.cwd, original: o })) throw refused(`This session moved to another folder, like a worktree, so nothing changed. Start a new session in the folder whose ${what} you want to change.`, 'moved');
  };

  c.hooksInfo = async () => { try { return hooksOf(await ask('get_hooks_listing')) || errorOf('Claude Code did not list its hooks.'); } catch (e) { return errorOf(e); } };
  c.editHook = (raw) => queued(async () => {
    const e = hookEditOf(raw);
    if (!e) throw refused('Not a hook edit.', 'invalid');
    const before = await ask('get_hooks_listing');
    await guard(e.source, 'hooks');
    const r = await edit('edit-hook', e);
    if (r.failed) {
      const said = saidOf(r, 'the hook');
      const refusal = hookRefusalOf(r.stdout);
      if (refusal) throw fail(hookRefusalWords(refusal, e), codeOf(r.stdout) || 'refused', { detail: said, result: { refusal } });
      throw fail(hookWords(said), codeOf(r.stdout) || 'failed', { detail: said });
    }
    if (hookUnchanged(e) && hookShows(before, e)) return hookSettled(hooksOf(before), e, { shown: !r.unconfirmed, unconfirmed: r.unconfirmed });
    const read = await again(() => ask('get_hooks_listing'), (l) => hookShows(l, e), before);
    return hookSettled(hooksOf(read.value), e, { shown: read.shown, unconfirmed: r.unconfirmed });
  });

  c.permissionRulesInfo = async () => { try { return rulesOf((await ask('list_permission_rules') || {}).state) || errorOf('Claude Code did not list its permission rules.'); } catch (e) { return errorOf(e); } };
  c.addPermissionRules = (rules, behavior, destination) => queued(async () => {
    const e = ruleAddOf(rules, behavior, destination);
    if (!e) throw refused('invalid request', 'invalid');
    const before = await stateOf();
    await guard(e.destination, 'rules', text(before.originalCwd));
    const r = await edit('edit-permission-rules', { op: 'add', ...e });
    if (r.failed) throw fail(saidOf(r, 'the permission rule'), codeOf(r.stdout) || 'failed');
    const { warnings, stored } = r.unconfirmed ? { warnings: [], stored: [] } : storedOf(r.stdout);
    const want = stored.length ? stored : r.unconfirmed ? e.rules : [];
    const read = await again(stateOf, (s) => rulesAdded(s, before, want, e.behavior, e.destination), before);
    const out = rulesSettled(rulesOf(read.value), { shown: read.shown, unconfirmed: r.unconfirmed, op: 'add', behavior: e.behavior, where: e.destination });
    return warnings.length ? { ...out, warnings } : out;
  });
  c.removePermissionRule = (rule, behavior, source) => queued(async () => {
    const e = ruleRemoveOf(rule, behavior, source);
    if (!e) throw refused('invalid request', 'invalid');
    const before = await stateOf();
    await guard(e.source, 'rules', text(before.originalCwd));
    const r = await edit('edit-permission-rules', { op: 'remove', ...e });
    if (r.failed) throw fail(saidOf(r, 'the permission rule'), codeOf(r.stdout) || 'failed');
    const read = await again(stateOf, (s) => !ruleThere(s, e), before);
    return rulesSettled(rulesOf(read.value), { shown: read.shown, unconfirmed: r.unconfirmed, op: 'remove', behavior: e.behavior, where: e.source });
  });

  c.memoryInfo = async () => { try { return memoryOf(await ask('get_memory_dialog')) || errorOf(MEMORY_WORDS.shapeOfDialog); } catch (e) { return errorOf(e); } };
  c.setMemorySetting = (setting, enabled) => queued(async () => {
    if (!MEMORY_SETTINGS.includes(setting) || typeof enabled !== 'boolean') throw refused('Not a memory setting toggle.', 'invalid');
    const before = await ask('get_memory_dialog');
    const sw = plain(before) ? (setting === 'autoMemoryEnabled' ? before.auto_memory : before.auto_dream) : null;
    if (setting === 'autoDreamEnabled' && plain(sw) && sw.shown !== true) throw refused('Auto-dream is not offered in this session.', 'locked');
    if (plain(sw) && sw.toggleable === false) throw refused(`${setting === 'autoMemoryEnabled' ? 'Auto-memory' : 'Auto-dream'} is ${text(sw.status) || (sw.enabled ? 'on' : 'off')}.`, 'locked');
    const r = await edit('edit-memory-settings', { [setting]: enabled });
    if (r.failed) throw fail(saidOf(r, 'the memory setting'), 'failed');
    const read = await again(() => ask('get_memory_dialog'), (d) => memoryShows(d, setting, enabled), before);
    return memorySettled(memoryOf(read.value), { shown: read.shown, unconfirmed: r.unconfirmed });
  });
  c.readMemoryFile = async (row) => readMemory(await ask('get_memory_dialog'), row, opts());
  c.writeMemoryFile = (row, content, version) => queued(async () => writeMemory(await ask('get_memory_dialog'), row, content, version, opts()));
  c.deleteMemoryFile = (row, version) => queued(async () => {
    const r = await deleteMemory(await ask('get_memory_dialog'), row, version, opts());
    let after = null;
    try { after = memoryOf(await ask('get_memory_dialog')); } catch (e) { log(`the memory dialog could not be read again after a delete: ${(e && e.message) || e}`); }
    return { ...(after || {}), ...r };
  });
  c.memoryFileToOpen = async (row) => instructionsFileOf(row, opts());
  c.memoryFolderToOpen = async (row) => memoryFolderToOpen(row, opts());
  return c;
}

module.exports = { attach, hooksOf, hookEditOf, hookKey, hookWritten, hookUnchanged, hookShows, hookWords, hookRefusalWords, hookRefusalOf, hookSettled, hookNotices,
  NOT_READ, rulesOf, ruleAddOf, ruleRemoveOf, rulesAdded, storedOf, rulesSettled, memoryOf, memoryShows, memorySettled, stampModified, indexLinks, memoryFolderOf, readMemory, writeMemory,
  deleteMemory, instructionsFileOf, memoryFolderToOpen, runSubcommand, saidOf, codeOf, folderMoved, versionOf, sameVersion, CALLS, SETTINGS, HOOK_TYPES, HOOK_BADGES, RULE_SOURCES,
  MEMORY_SETTINGS, MEMORY_WORDS, MEMORY_PENDING };
