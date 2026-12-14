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
 *                 marketplaces' plugins not installed) and `plugin marketplace list --json`
 *   auto mode     the answer to initialize: whether to offer auto mode as the default permission mode
 *                 (auto_default_nudge, the mode the user is in now), whether the user has seen that auto mode is the
 *                 default (auto_default_notice_seen), whether the program fell back to auto mode as the default
 *                 (permission_mode_from_default_fallback), and an offer to use auto mode instead of bypassing
 *                 permissions (bypass_auto_offer); and whether the settings or the model rule auto mode out
 *   dialogs       a request_user_dialog the program sends a host that names its kind in initialize
 *                 (supportedDialogKinds): auto_mode_server_fallback, when auto mode runs on the program's built-in
 *                 classifier and asks whether to go on (Continue) or end the turn (Stop). It is answered with
 *                 { behavior: 'completed', result } or { behavior: 'cancelled' }.
 *
 * Each dialog's call starts the conversation's program when it does not run, as Claude Code's panel starts it to fill a
 * dialog; it resolves to null with `error` when the program cannot start.
 */
const childProcess = require('child_process');
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');

const ASK_MS = 30000;
const PLUGIN_MS = 60000;
/* The dialog kinds the engine can put to the user. */
const DIALOG_KINDS = Object.freeze(['auto_mode_server_fallback']);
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
 * What the answer to initialize `info` says of auto mode for a page's cards, with `effective` the settings get_settings
 * gave and `answered` true once the user answered the offer here:
 *   { nudge, noticeSeen, fromDefaultFallback, bypassOffer, available }
 * `nudge` is the mode the user is in when the program offers to make auto mode the default ('' when it does not, and
 * 'bypassLaunch' for its offer to use auto mode instead of bypassing permissions); `available` is 'available',
 * 'settings' (the settings turn auto mode off), 'model' (the model cannot run it) or 'unknown'.
 */
function autoModeOf(info, { effective = null, model = '', answered = false } = {}) {
  const i = info && typeof info === 'object' ? info : {};
  const offer = i.bypass_auto_offer && typeof i.bypass_auto_offer === 'object' ? { isFree: i.bypass_auto_offer.is_free === true, asksReason: i.bypass_auto_offer.asks_reason === true } : null;
  const nudge = answered ? '' : offer ? 'bypassLaunch' : NUDGES.includes(i.auto_default_nudge) ? i.auto_default_nudge : '';
  const e = effective && typeof effective === 'object' ? effective : null;
  const off = e && ((e.permissions && e.permissions.disableAutoMode === 'disable') || e.disableAutoMode === 'disable');
  const models = Array.isArray(i.models) ? i.models : [];
  const m = models.find((x) => x && (x.value === model || x.resolvedModel === model)) || models.find((x) => x && x.value === 'default');
  const available = !info ? 'unknown' : off ? 'settings' : m && m.supportsAutoMode === false ? 'model' : m ? 'available' : 'unknown';
  return {
    nudge, noticeSeen: i.auto_default_notice_seen === true, fromDefaultFallback: i.permission_mode_from_default_fallback === true && i.current_permission_mode === 'auto',
    ...(offer && !answered ? { bypassOffer: offer } : {}), available,
  };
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
 */
function dialogOf(req, requestId) {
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

/*
 * The plugins of a channel's program, by its command line: { installed, available, marketplaces, error }.
 *   installed     [{ id, name, marketplace, version, scope, enabled, displayName, summary, category, builtin }]
 *   available     with `available`: [{ id, name, description, marketplace, version }]
 *   marketplaces  [{ name, source, path }]
 * `run(command, args, { cwd, env, timeout })` is a Promise of { stdout } (execFile's by default).
 */
async function listPlugins({ launch, cwd, available = false, marketplaces = true, run = execRun }) {
  const out = { installed: [], available: [], marketplaces: [] };
  const go = async (args) => {
    const l = launch(args);
    if (!l) throw new Error('No Claude Code program was found.');
    return run(l.command, l.args, { cwd, env: l.env, timeout: PLUGIN_MS });
  };
  const list = ['plugin', 'list', '--json', ...(available ? ['--available'] : [])];
  let raw;
  try { raw = await go([...list, '--locked-off']); } catch (e) {
    if (!/locked-off|unknown option/i.test(String((e && e.message) || ''))) { out.error = String((e && e.message) || e); return out; }
    try { raw = await go(list); } catch (e2) { out.error = String((e2 && e2.message) || e2); return out; }
  }
  let d;
  try { d = JSON.parse(raw.stdout); } catch (_) { out.error = 'Claude Code did not list its plugins as JSON.'; return out; }
  const installed = Array.isArray(d) ? d : d && Array.isArray(d.installed) ? d.installed : [];
  out.installed = installed.filter((p) => p && typeof p.id === 'string').map((p) => {
    const at = p.id.lastIndexOf('@');
    const row = { id: p.id, name: at > 0 ? p.id.slice(0, at) : p.id, marketplace: at > 0 ? p.id.slice(at + 1) : '', version: text(p.version), scope: text(p.scope), enabled: p.enabled === true };
    if (p.displayName) row.displayName = text(p.displayName);
    if (p.summary || p.description) row.summary = text(p.summary || p.description);
    if (p.category) row.category = text(p.category);
    if (row.marketplace === 'builtin') row.builtin = true;
    if (p.projectEnabled === true) row.projectEnabled = true;
    return row;
  });
  if (available && d && Array.isArray(d.available)) {
    out.available = d.available.filter((p) => p && typeof p.pluginId === 'string').map((p) => ({
      id: p.pluginId, name: text(p.name), description: text(p.description), marketplace: text(p.marketplaceName), ...(p.version ? { version: text(p.version) } : {}),
    }));
  }
  if (marketplaces) {
    try {
      const m = JSON.parse((await go(['plugin', 'marketplace', 'list', '--json'])).stdout);
      out.marketplaces = (Array.isArray(m) ? m : []).filter((x) => x && typeof x.name === 'string').map((x) => ({ name: x.name, source: text(x.source), path: text(x.path || x.url || x.repo) }));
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

module.exports = { statusOf, mcpOf, settingsErrorsOf, skillsOf, sandboxOf, autoModeOf, writeDefaultMode, dialogOf, listPlugins, execRun, DIALOG_KINDS, FALLBACK_TEXT, ASK_MS };
