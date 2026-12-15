// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The writes of Claude Code's Plugins dialog, made as Claude Code's panel makes them: not over a program's control
 * channel but by its command line, in the folder of the conversation the dialog is opened from:
 *
 *   install       claude plugin install [--scope <scope>] --json -- <id>
 *   enable        claude plugin enable|disable [--scope <scope>] --json -- <id>
 *   uninstall     claude plugin uninstall --scope <scope> [--keep-data] -- <id>
 *   update        claude plugin update [--scope <scope>] --json -- <id> (to its marketplace's latest version)
 *   options       claude plugin configure --json -- <id>, and with --values-stdin the values to save on its input
 *   marketplaces  claude plugin marketplace add [--from-link] [--json] -- <source>,
 *                 claude plugin marketplace remove --json -- <name>, and
 *                 claude plugin marketplace update --json -- <name> (the Marketplaces tab's refresh)
 *
 * `scope` is user (the user settings), project (.claude/settings.json, which a team shares) or local
 * (.claude/settings.local.json, the user's own in that folder); an update may also name managed, a plugin the
 * organization's settings install. With --json the program ends its output with one line
 * of JSON, { command, plugin, outcome: 'ok' | 'failed', failureCode, installedScope, governingScope, dependencies,
 * reverseDependents, disableFirst, nonce }; CLAUDE_CODE_RESULT_NONCE, new for each run, tells that line from anything
 * a plugin's own command prints (a marketplace's command is named marketplace-add, marketplace-remove or
 * marketplace-update there). A
 * program that does not know --json is run again without it. Uninstall, and adding a marketplace from a link, are run
 * without it, as the panel runs them.
 *
 * A failure is an Error whose message is what Claude Code's panel says for it, then, on a line of its own, what the
 * program said; `code` is the program's failureCode, or 'timeout', 'unavailable', 'failed', or 'refused' for a request
 * not made at all, and `failure` holds the program's other fields.
 *
 * A program that runs already does not load what changed until it is told: reloadProgram() sends it get_settings, so
 * that it reads the settings files again, then reload_plugins, as the panel does after each change.
 *
 * Agent Tower's work plan plugin (WORK_PLAN) is listed as any other user plugin, and turning it off is allowed, as the
 * panel allows it. Uninstalling it is refused: that deletes its data folder, where the plans are, unless --keep-data
 * is given, and Agent Tower registers the plugin again within seconds.
 */
const childProcess = require('child_process');
const crypto = require('crypto');

const SCOPES = Object.freeze(['user', 'project', 'local']);
const WORK_PLAN = 'agent-work-plan@agent-tower';
/* The marketplace the work plan plugin is installed from, which Agent Tower keeps for it. */
const WORK_PLAN_MARKET = WORK_PLAN.slice(WORK_PLAN.indexOf('@') + 1);
const NONCE_VAR = 'CLAUDE_CODE_RESULT_NONCE';
/* The panel's limits: a command that reaches the network, and an install, which may run a command the plugin declares. */
const NETWORK_MS = 120000;
const INSTALL_MS = NETWORK_MS + 600000;
const RELOAD_MS = 30000;
const OUTPUT_MAX = 10 * 1024 * 1024;
const ADMIN = 'Ask an admin if you need it.';
/* Where each scope keeps the setting, as the panel names it. */
const WHERE = Object.freeze({ project: '.claude/settings.json, which your team shares', local: '.claude/settings.local.json, which is just yours', user: 'your user settings' });
const DEPENDENCIES = ["This plugin's dependencies can't be installed.", "A plugin it needs is missing, or the versions don't fit together. Copy the error to see which."];
/* What the panel says when an install fails for these reasons. */
const INSTALL_WORDS = Object.freeze({
  dependency_resolution_failed: DEPENDENCIES, dependency_version_conflict: DEPENDENCIES, dependency_pinned_version_unsatisfied: DEPENDENCIES,
  plugin_policy_blocked: ["Your organization doesn't allow this plugin.", ADMIN],
  marketplace_policy_blocked: ["Your organization doesn't allow plugins from this plugin's marketplace.", ADMIN],
  dependency_policy_blocked: ["This plugin needs a plugin your organization doesn't allow.", ADMIN],
  installed_from_other_marketplace: ['This plugin is already installed from another marketplace.', 'Uninstall the copy in your Installed list first.'],
  engine_range: ['This plugin needs another version of Claude Code.', 'This plugin, or a plugin it needs, says it works only with other versions of Claude Code. Copy the error to see which.'],
  plugin_folder_held: ["A plugin couldn't be installed alongside another one.", 'This plugin, or a plugin it needs, would use the same folder as another plugin. Copy the error to see which one and what to do.'],
  error_network: ["This plugin's source couldn't be reached.", 'Check your connection, then try again.'],
  directory_unavailable: ["This plugin's marketplace couldn't be read.", 'Try again, or copy the error to see why.'],
});
/* What the panel says, [title, message], when adding (verb 'add'), removing ('remove') or refreshing ('update') a
   marketplace failed for `code`; null for others. */
function marketWords(verb, code) {
  const add = verb === 'add';
  const none = add ? "This marketplace wasn't added." : 'Nothing changed.';
  switch (code) {
    case 'invalid_source': return ["This source can't be used.", "Check that it's a GitHub owner/repo, a git URL, a URL or path to a marketplace.json file, or a folder that exists. Copy the error to see why."];
    case 'network_location': return add ? ["This marketplace's location is on a network drive or couldn't be checked.",
      `To add it, list it under extraKnownMarketplaces in your Claude Code user settings, or ask an admin to list it in your organization's settings. ${none}`] : null;
    case 'source_blocked_by_policy': return ["Your organization doesn't allow this marketplace.", ADMIN];
    case 'manifest_missing': return add ? ['This source has no marketplace file.', `A folder or repository needs a .claude-plugin/marketplace.json file. ${none} Copy the error to see why.`]
      : ["This marketplace's source no longer has a marketplace file.", 'You can remove it from this tab if it has moved. Copy the error to see why.'];
    case 'manifest_invalid': return add ? ["This source's marketplace file isn't valid.", `${none} Copy the error to see why.`] : ["This marketplace's file isn't valid.", 'Copy the error to see why.'];
    case 'not_configured': return ['This marketplace is no longer added.', 'The list was out of date.'];
    case 'managed': return add ? ['Your organization already provides a marketplace with this name.', none]
      : [`This marketplace can't be ${verb === 'remove' ? 'removed' : 'refreshed'} here.`, 'Your organization provides it.'];
    case 'name_taken': return ['You already have a marketplace with nearly the same name.',
      `The names differ only in letter case or in characters folder names ignore, so both can't be added. ${none} Copy the error to see which.`];
    case 'declared': return ['Settings already list a marketplace with this name.', `That entry names a different source. ${none}`];
    default: return null;
  }
}
const ORGANIZATION = new Set(['managed_settings_override', 'managed_name_locked', 'plugin_policy_blocked', 'marketplace_policy_blocked', 'local_plugin_dirs_blocked']);

const text = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);
/* A plugin id's name, as the panel names a plugin in its sentences. */
const nameOf = (id) => { const s = text(id); const at = s.lastIndexOf('@'); return at > 0 ? s.slice(0, at) : s; };
const listed = (ids) => { const q = ids.map((x) => `"${nameOf(x)}"`); return q.length > 1 ? `${q.slice(0, -1).join(', ')} and ${q[q.length - 1]}` : q[0] || ''; };
/* The program's own words: its error output without colours, an "Error:" head or a cross mark. */
const said = (s) => text(s).replace(/\u001B\[[0-9;]*m/g, '').trim().replace(/^(?:Error:\s*|[✘✖×]\s*)/, '').slice(0, 4000);

/* An Error for a request the engine does not make. */
function refused(message, code = 'refused') {
  return Object.assign(new Error(message), { code, kind: 'refused' });
}

/* The arguments that name `scope`; none for no scope. */
function scopeArgs(scope) {
  if (scope === undefined || scope === null || scope === '') return [];
  if (!SCOPES.includes(scope)) throw refused('Unsupported plugin scope', 'invalid');
  return ['--scope', scope];
}

/* A plugin id the command line can be given: name@marketplace, not an option. */
function checkId(id, what = 'Not a plugin id.', max = 500) {
  const s = text(id).trim();
  if (!s || s.length > max || s.startsWith('-') || /[\r\n\0]/.test(s)) throw refused(what, 'invalid');
  return s;
}

/*
 * Runs `command` with `args`; resolves to { code, signal, stdout, stderr, timedOut, tooLarge } whatever it exits with,
 * and rejects only when it cannot be started. `stdin` is written to its input, which is then closed.
 */
function runCommand(command, args, { cwd, env, timeout = NETWORK_MS, stdin, maxBuffer = OUTPUT_MAX } = {}) {
  return new Promise((resolve, reject) => {
    const shell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(command);
    let child;
    try { child = childProcess.spawn(command, args, { cwd, env, windowsHide: true, shell, stdio: ['pipe', 'pipe', 'pipe'] }); } catch (e) { reject(e); return; }
    let out = '', err = '', size = 0, timedOut = false, tooLarge = false, settled = false;
    const stop = () => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } };
    const timer = setTimeout(() => { timedOut = true; stop(); }, timeout);
    const take = (into) => (d) => {
      size += d.length;
      if (size > maxBuffer) { tooLarge = true; stop(); return; }
      if (into === 'out') out += d; else err += d;
    };
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', take('out'));
    child.stderr.on('data', take('err'));
    child.on('error', (e) => { if (settled) return; settled = true; clearTimeout(timer); reject(e); });
    child.on('close', (code, signal) => { if (settled) return; settled = true; clearTimeout(timer); resolve({ code, signal, stdout: out, stderr: err, timedOut, tooLarge }); });
    child.stdin.on('error', () => { /* it exited before reading */ });
    child.stdin.end(stdin === undefined ? undefined : String(stdin));
  });
}

/* The last line of `stdout` when it is this run's result line, else null. */
function resultOf(stdout, { command, plugin, nonce }) {
  const lines = text(stdout).trimEnd().split('\n');
  let r;
  try { r = JSON.parse(lines[lines.length - 1] || ''); } catch (_) { return null; }
  if (!r || typeof r !== 'object' || r.command !== command || r.nonce !== nonce) return null;
  if (plugin && r.plugin !== undefined && r.plugin !== plugin) return null;
  return r.outcome === 'ok' || r.outcome === 'failed' ? r : null;
}

/* What the panel says, [title, message], when turning a plugin on or off failed with `f`'s failureCode; null for others. */
function toggleWords(f, enabled) {
  const r = enabled ? 'on' : 'off';
  const cannot = `This plugin can't be turned ${r} here.`;
  const code = f.failureCode;
  if (ORGANIZATION.has(code)) return [cannot, "Your organization's settings decide this plugin."];
  switch (code) {
    case 'already_in_goal_state': return [`This plugin is already ${r}.`, 'The list was out of date.'];
    case 'not_installed_at_scope':
      if (WHERE[f.installedScope]) return [`This plugin is set in ${WHERE[f.installedScope]}.`, `Turn it ${r} there instead.`];
      return f.installedScope === 'managed' ? [cannot, "Your organization's settings decide this plugin."] : ['This plugin is no longer installed here.', 'The list was out of date.'];
    case 'governed_elsewhere':
      return WHERE[f.governingScope] ? [`This plugin is set in ${WHERE[f.governingScope]}, and that setting wins.`, `Turn it ${r} there instead.`]
        : [cannot, 'Settings elsewhere decide this plugin. Copy the error to see which.'];
    case 'required_by_organization': return [cannot, strings(f.reverseDependents).length ? 'A plugin your organization requires uses it.' : 'Your organization requires this plugin.'];
    case 'ambiguous_marketplace': return [cannot, 'More than one marketplace has a plugin of this name. Copy the error to see which.'];
    case 'dependency_policy_blocked': return ["This plugin needs a plugin your organization doesn't allow.", ADMIN];
    case 'settings_flag_override': return [cannot, 'This session was started with settings that decide this plugin.'];
    case 'required_by_dependents': {
      const first = strings(f.disableFirst);
      if (first.length) return ['Other plugins still use this plugin.', `${listed(first)} ${first.length === 1 ? 'needs' : 'need'} this plugin. Turn ${first.length === 1 ? listed(first) : 'them'} off too?`];
      const rev = strings(f.reverseDependents);
      return rev.length ? ['Other plugins still use this plugin.', `${listed(rev)} ${rev.length === 1 ? 'uses' : 'use'} it. Turn ${rev.length === 1 ? 'it' : 'them'} off first.`]
        : ['Other plugins still use this plugin.', 'Turn them off first. Copy the error to see which.'];
    }
    case 'dependency_missing':
    case 'dependency_disabled': {
      const deps = strings(f.dependencies);
      const one = deps.length === 1;
      if (!deps.length) return ['This plugin needs plugins that are missing or turned off.', 'Copy the error to see which.'];
      if (code === 'dependency_missing') return [one ? "This plugin needs a plugin that isn't installed." : "This plugin needs plugins that aren't installed.", `It needs ${listed(deps)}. Install ${one ? 'it' : 'them'} first, then turn this plugin on.`];
      return [one ? 'This plugin needs a plugin that is turned off.' : 'This plugin needs plugins that are turned off.', `It needs ${listed(deps)}, which ${one ? 'is' : 'are'} turned off. Turn ${one ? listed(deps) : 'them'} on too?`];
    }
    default: return null;
  }
}

/* Whether `run` added a marketplace from a link (pluginCommand marks it). */
const fromLinkOf = (run) => !!(run && run.fromLink);
/* What the panel says, [title, message], when `verb` failed: by its failureCode, else by how the run ended. */
function wordsOf(verb, f, run, enabled) {
  if (verb === 'install') {
    if (/^(?:command_source_|entry_helper_|entry_archive_)/.test(text(f.failureCode))) return ["This plugin couldn't be installed.", 'Claude Code stopped it because of a command or download it needs. Copy the error to see why.'];
    if (Object.prototype.hasOwnProperty.call(INSTALL_WORDS, f.failureCode)) return INSTALL_WORDS[f.failureCode];
  }
  if (verb === 'enable' || verb === 'disable') { const w = toggleWords(f, enabled); if (w) return w; }
  const market = /^marketplace-/.test(verb);
  if (market) { const w = marketWords(verb.slice('marketplace-'.length), f.failureCode); if (w) return w; }
  if (!run) return ["Claude Code couldn't be started.", 'Try again, or copy the error to see what happened.'];
  const doing = verb === 'install' ? 'installing this plugin' : verb === 'uninstall' ? 'uninstalling this plugin' : verb === 'marketplace-add' ? 'adding this marketplace'
    : verb === 'marketplace-remove' ? 'removing this marketplace' : verb === 'marketplace-update' ? 'refreshing this marketplace' : verb === 'update' ? 'updating this plugin'
      : verb === 'configure' ? "reading this plugin's options" : verb === 'configure-save' ? "saving this plugin's options" : `turning this plugin ${enabled ? 'on' : 'off'}`;
  if (run.timedOut) return [`${doing.charAt(0).toUpperCase()}${doing.slice(1)} took too long.`, 'It was stopped. Try again, or copy the error to see what happened.'];
  if (verb === 'configure') return ["This plugin's options couldn't be loaded.", 'Try again, or copy the error to see what happened.'];
  if (verb === 'configure-save') return ["This plugin's options weren't saved.", 'Try again, or copy the error to see what happened.'];
  if (verb === 'uninstall') return ["This plugin wasn't uninstalled.", 'Try again, or copy the error to see what happened.'];
  if (verb === 'marketplace-add' && !fromLinkOf(run)) return [`Something went wrong while ${doing}.`, 'Check the source, then try again, or copy the error to see what happened.'];
  return [`Something went wrong while ${doing}.`, 'Try again, or copy the error to see what happened.'];
}

/* The Error of a failed `verb`: the panel's words, then the program's on a line of their own. */
function failureOf(verb, { result, run, spawnError, enabled, timeout }) {
  const f = result && result.outcome === 'failed' ? result : {};
  const [title, message] = wordsOf(verb, f, spawnError ? null : run, enabled);
  const detail = spawnError ? said(spawnError.message) : run.timedOut ? `Claude Code timed out after ${Math.round(timeout / 1000)}s.`
    : run.tooLarge ? 'Claude Code printed more than it may.' : said(f.message) || said(run.stderr) || `Claude Code exited with code ${run.code}.`;
  const e = new Error(`${title} ${message}${detail ? `\n${detail}` : ''}`);
  e.code = text(f.failureCode) || (spawnError ? 'unavailable' : run.timedOut ? 'timeout' : 'failed');
  e.kind = 'plugin';
  e.failure = { detail };
  for (const k of ['installedScope', 'governingScope']) if (typeof f[k] === 'string') e.failure[k] = f[k];
  for (const k of ['dependencies', 'reverseDependents', 'disableFirst']) if (strings(f[k]).length) e.failure[k] = strings(f[k]);
  return e;
}

/*
 * Runs `claude plugin <verb> <flags> -- <id>` through `launch(args)` ({ command, args, env } or null) and `run`
 * (runCommand's shape); resolves to the result line (null without one) when it worked, rejects with failureOf(). The
 * verbs marketplace-add and marketplace-remove run `claude plugin marketplace add|remove`.
 */
async function pluginCommand({ launch, run = runCommand, cwd, verb, id, flags = [], json = true, timeout = NETWORK_MS, enabled }) {
  const nonce = crypto.randomBytes(16).toString('hex');
  const words = /^marketplace-/.test(verb) ? ['marketplace', verb.slice('marketplace-'.length)] : [verb];
  const go = (withJson) => {
    const l = launch(['plugin', ...words, ...flags, ...(withJson ? ['--json'] : []), '--', id]);
    if (!l) throw Object.assign(new Error('No Claude Code program was found.'), { code: 'ENOENT' });
    return run(l.command, l.args, { cwd, env: withJson ? { ...l.env, [NONCE_VAR]: nonce } : l.env, timeout });
  };
  let r, withJson = json;
  try {
    r = await go(withJson);
    if (withJson && r.code !== 0 && /unknown option '--json'/.test(said(r.stderr))) { withJson = false; r = await go(false); }
  } catch (e) { throw failureOf(verb, { spawnError: e, enabled, timeout }); }
  if (flags.includes('--from-link')) r = { ...r, fromLink: true };
  const result = withJson ? resultOf(r.stdout, { command: verb, plugin: id, nonce }) : null;
  if (r.code === 0 && !r.timedOut && !r.tooLarge && (!result || result.outcome === 'ok')) return result;
  throw failureOf(verb, { result, run: r, enabled, timeout });
}

/* Installs plugin `id` (from a marketplace the program knows) for `scope`. */
async function installPlugin({ launch, run, cwd, id, scope }) {
  return pluginCommand({ launch, run, cwd, verb: 'install', id: checkId(id), flags: scopeArgs(scope), timeout: INSTALL_MS });
}

/* Turns plugin `id` on or off for `scope`, or where the program decides when no scope is given. */
async function setPluginEnabled({ launch, run, cwd, id, enabled, scope }) {
  if (typeof enabled !== 'boolean') throw refused('Say whether to turn the plugin on or off.', 'invalid');
  return pluginCommand({ launch, run, cwd, verb: enabled ? 'enable' : 'disable', id: checkId(id), flags: scopeArgs(scope), enabled });
}

/* Uninstalls plugin `id` from `scope`; its data folder is kept with `keepData`. */
async function uninstallPlugin({ launch, run, cwd, id, scope, keepData = false }) {
  const pid = checkId(id);
  if (!SCOPES.includes(scope)) throw refused('Unsupported plugin scope', 'invalid');
  if (pid === WORK_PLAN) throw refused('Agent Tower keeps this plugin installed, and uninstalling it deletes your plans. Turn it off instead.');
  return pluginCommand({ launch, run, cwd, verb: 'uninstall', id: pid, flags: [...scopeArgs(scope), ...(keepData === true ? ['--keep-data'] : [])], json: false });
}

/* Adds the marketplace at `source` (a GitHub owner/repo, a git URL, a URL or path of a marketplace.json file, or a
   folder), as the Marketplaces tab adds one the user typed; `fromLink` adds one a link named, as the panel does. */
async function addMarketplace({ launch, run, cwd, source, fromLink = false }) {
  const s = checkId(source, "This source can't be used.", 4000);
  return pluginCommand({ launch, run, cwd, verb: 'marketplace-add', id: s, flags: fromLink === true ? ['--from-link'] : [], json: fromLink !== true });
}

/* Removes the marketplace named `name`; Claude Code uninstalls the plugins installed from it. The one Agent Tower's work
   plan plugin comes from is refused, as uninstalling that plugin is. */
async function removeMarketplace({ launch, run, cwd, name }) {
  const n = checkId(name, 'Not a marketplace name.');
  if (n === WORK_PLAN_MARKET) throw refused('Agent Tower keeps this marketplace for its work plan plugin, and removing it uninstalls the plugin and deletes your plans. Turn the plugin off instead.');
  return pluginCommand({ launch, run, cwd, verb: 'marketplace-remove', id: n });
}

/* Updates the marketplace named `name` from its source, as the Marketplaces tab's refresh does. */
async function refreshMarketplace({ launch, run, cwd, name }) {
  return pluginCommand({ launch, run, cwd, verb: 'marketplace-update', id: checkId(name, 'Not a marketplace name.') });
}

/* The scopes an update may name, and the panel's names for the reasons the program gives for skipping one. */
const UPDATE_SCOPES = Object.freeze([...SCOPES, 'managed']);
const SKIPPED_BECAUSE = Object.freeze({ pinner_blocked: 'pinned', snapshot_file_refused: 'version_unreadable', engine_range: 'claude_code_version' });

/*
 * Updates plugin `id` to its marketplace's latest version, for `scope`, or where the program finds it when none is
 * given. Resolves, as the panel reads the result line, to { needsRestart: true } when the plugin changed (or the
 * program said nothing of it), else to { needsRestart: false, updateOutcome: 'up_to_date' | 'skipped', skippedBecause?:
 * 'pinned' | 'version_unreadable' | 'claude_code_version', refreshFailed?, tagListingFailed? }: the marketplace or the
 * plugin's released versions could not be checked.
 */
async function updatePlugin({ launch, run, cwd, id, scope }) {
  const named = scope !== undefined && scope !== null && scope !== '';
  if (named && !UPDATE_SCOPES.includes(scope)) throw refused('Unsupported plugin scope', 'invalid');
  const r = await pluginCommand({ launch, run, cwd, verb: 'update', id: checkId(id), flags: named ? ['--scope', scope] : [], timeout: INSTALL_MS });
  const outcome = r && typeof r.updateOutcome === 'string' ? r.updateOutcome : '';
  if (outcome !== 'up_to_date' && outcome !== 'skipped') return { needsRestart: true, ...(outcome ? { updateOutcome: outcome } : {}) };
  const because = outcome === 'skipped' ? SKIPPED_BECAUSE[r.skipReason] : undefined;
  return { needsRestart: false, updateOutcome: outcome, ...(because ? { skippedBecause: because } : {}),
    ...(r.refreshFailed === true ? { refreshFailed: true } : {}), ...(r.tagListingFailed === true ? { tagListingFailed: true } : {}) };
}

/*
 * Runs `claude plugin configure --json [flags] -- <id>` with `stdin`; resolves to the JSON it prints, rejects with
 * failureOf(verb). A save the program refuses says which option and why, { option, message }, in the error's `refused`.
 */
async function configureCommand({ launch, run = runCommand, cwd, id, flags = [], stdin, verb }) {
  let r;
  try {
    const l = launch(['plugin', 'configure', '--json', ...flags, '--', id]);
    if (!l) throw Object.assign(new Error('No Claude Code program was found.'), { code: 'ENOENT' });
    r = await run(l.command, l.args, { cwd, env: l.env, timeout: NETWORK_MS, stdin });
  } catch (e) { throw failureOf(verb, { spawnError: e, timeout: NETWORK_MS }); }
  let data = null;
  try { data = JSON.parse(text(r.stdout).trim()); } catch (_) { data = null; }
  const ok = !!data && typeof data === 'object' && !Array.isArray(data);
  if (r.code === 0 && !r.timedOut && !r.tooLarge && ok && !data.refused) return data;
  /* What the program printed instead of its JSON says why, when its error output is empty. */
  const e = failureOf(verb, { result: null, run: (text(r.stderr).trim() || ok) ? r : { ...r, stderr: r.stdout }, timeout: NETWORK_MS });
  const why = ok && data.refused && typeof data.refused === 'object' && typeof data.refused.message === 'string' ? data.refused : null;
  if (why) e.refused = { ...(typeof why.option === 'string' ? { option: why.option } : {}), message: said(why.message) };
  throw e;
}

/* The options plugin `id` declares, their values and the ones left unset, as the program gives them. */
async function pluginOptions({ launch, run, cwd, id }) {
  return configureCommand({ launch, run, cwd, id: checkId(id), verb: 'configure' });
}

/* The most options, and the longest value, a save gives the program. */
const OPTIONS_MAX = 200;
const VALUE_MAX = 10000;
/*
 * Saves `values`, { option: value } with each value a string of one line, for plugin `id`; the options left out keep
 * theirs. Resolves to { saved, needsRestart }: the options the program changed, which a program that runs takes once
 * restarted.
 */
async function savePluginOptions({ launch, run, cwd, id, values }) {
  const pid = checkId(id);
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw refused('Not a set of plugin options.', 'invalid');
  const entries = Object.entries(values);
  if (entries.length > OPTIONS_MAX || entries.some(([k, v]) => !k || k.length > 500 || typeof v !== 'string' || v.length > VALUE_MAX || /[\r\n]/.test(v))) {
    throw refused('Each option takes one line of text.', 'invalid');
  }
  const r = await configureCommand({ launch, run, cwd, id: pid, flags: ['--values-stdin'], stdin: JSON.stringify(Object.fromEntries(entries)), verb: 'configure-save' });
  const saved = strings(r && r.saved);
  return { saved, needsRestart: saved.length > 0 };
}

/*
 * Has a running program load its plugins again: get_settings, so that it reads the settings files the command line
 * changed, then reload_plugins. `request(subtype, fields, { timeout })` is its control channel's. Resolves to
 * { plugins, errors }, the plugins it loads now (their ids) and how many of them failed to load.
 */
async function reloadProgram(request, { timeout = RELOAD_MS } = {}) {
  await request('get_settings', {}, { timeout });
  const r = await request('reload_plugins', {}, { timeout });
  return { plugins: (r && Array.isArray(r.plugins) ? r.plugins : []).map((p) => text(p && (p.source || p.name))).filter(Boolean), errors: Number(r && r.error_count) || 0 };
}

module.exports = { installPlugin, setPluginEnabled, uninstallPlugin, updatePlugin, pluginOptions, savePluginOptions, addMarketplace, removeMarketplace, refreshMarketplace, reloadProgram, pluginCommand, runCommand, resultOf, failureOf, toggleWords, refused, said, SCOPES, WORK_PLAN, WORK_PLAN_MARKET, NONCE_VAR, RELOAD_MS };
